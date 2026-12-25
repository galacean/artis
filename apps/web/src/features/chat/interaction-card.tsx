import { useRef, useState } from 'react';
import { canonicalSerialize } from '@galacean/artis-app-protocol';
import type {
  CreativeInteractionSnapshot,
  InteractionAnswerValue,
  InteractionField,
  InteractionResponse,
} from '@galacean/artis-app-protocol';
import { translate as t, useDisplayMessage, localizedMessage, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { requestId } from '../../shared/request-id';
import { displayAnswer } from './model/interaction-replies';

type InteractionCardProps = {
  snapshot: CreativeInteractionSnapshot;
  onSubmit: (response: InteractionResponse) => Promise<void>;
}

function readTextAnswer (value: InteractionAnswerValue | undefined): string {
  return value?.kind === 'text' || value?.kind === 'custom' ? value.value : '';
}

function hasAnswerValue (value: InteractionAnswerValue | undefined): boolean {
  if (!value) {
    return false;
  }
  if (value.kind === 'text' || value.kind === 'custom') {
    return value.value.trim().length > 0;
  }
  if (value.kind === 'options') {
    return value.optionIds.length > 0;
  }
  if (value.kind === 'number') {
    return Number.isFinite(value.value);
  }

  return true;
}

// The submitted form is the user's reply, so it is shown as a user-side bubble.
export function InteractionReply ({ answers }: { answers: { id: string; label: string; text: string }[] }): React.JSX.Element {
  useLocale();

  return <article className='chat-message chat-message-user'>
    <div className='user-message-bubble interaction-reply'>{answers.map(answer => <div key={answer.id}><span>{answer.label}：</span>{answer.text}</div>)}</div>
  </article>;
}

export function InteractionSubmittedLine ({ snapshot, onSubmit }: InteractionCardProps): React.JSX.Element {
  useLocale();
  const [open, setOpen] = useState(false);

  return <div className='interaction-submitted-wrap'>
    <button type='button' className='interaction-submitted' aria-expanded={open} onClick={() => { setOpen(value => !value); }}>
      <Icon name='check' size={12} /><span>{t('chat:interactionCard.submitted')}{snapshot.request.title}</span><Icon name={open ? 'chevron-up' : 'chevron-down'} size={12} />
    </button>
    {open && <InteractionCard snapshot={snapshot} onSubmit={onSubmit} />}
  </div>;
}

export function InteractionCard ({ snapshot, onSubmit }: InteractionCardProps): React.JSX.Element {
  useLocale();
  const { request, state, response } = snapshot;
  const [answers, setAnswers] = useState<Record<string, InteractionAnswerValue>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useDisplayMessage();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const clientRequestIds = useRef(new Map<string, string>());
  const fieldRefs = useRef(new Map<string, HTMLElement>());
  const readonly = state !== 'pending';
  const setFieldRef = (fieldId: string) => (element: HTMLElement | null): void => {
    if (element) {
      fieldRefs.current.set(fieldId, element);
    } else {
      fieldRefs.current.delete(fieldId);
    }
  };

  const clientRequestId = (action: string, payload: unknown): string => {
    const key = canonicalSerialize({ interactionId: request.interactionId, interactionVersion: request.interactionVersion, briefVersion: request.briefVersion, action, payload });
    const existing = clientRequestIds.current.get(key);

    if (existing) {
      return existing;
    }
    const created = requestId();

    clientRequestIds.current.set(key, created);

    return created;
  };

  const send = async (action: InteractionResponse['action'], values?: InteractionResponse): Promise<void> => {
    if (submitting) {
      return;
    }
    if (action === 'submit' && request.kind === 'collect') {
      const missingFields = request.pages.flatMap(page => page.fields).filter(field => field.required && !hasAnswerValue(answers[field.fieldId]));

      if (missingFields.length > 0) {
        setFieldErrors(Object.fromEntries(missingFields.map(field => [field.fieldId, t('chat:interactionCard.fillInThisItem')])));
        fieldRefs.current.get(missingFields[0].fieldId)?.focus();

        return;
      }
      setFieldErrors({});
    }
    setSubmitting(true);
    setError(undefined);
    try {
      if (values) {
        await onSubmit(values);
      } else if (action === 'submit' && request.kind === 'collect') {
        await onSubmit({
          protocol: 'artis-interaction', version: 1, interactionId: request.interactionId,
          expectedInteractionVersion: request.interactionVersion, expectedBriefVersion: request.briefVersion,
          clientRequestId: clientRequestId('submit', answers), action: 'submit',
          answers: Object.entries(answers).map(([fieldId, value]) => ({ fieldId, value })),
        });
      } else if (action === 'cancel') {
        await onSubmit({
          protocol: 'artis-interaction', version: 1, interactionId: request.interactionId,
          expectedInteractionVersion: request.interactionVersion, expectedBriefVersion: request.briefVersion,
          clientRequestId: clientRequestId('cancel', {}), action: 'cancel',
        });
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught : localizedMessage('chat:interactionCard.submissionFailedTryAgain'));
    } finally {
      setSubmitting(false);
    }
  };

  const setAnswer = (fieldId: string, value: InteractionAnswerValue | undefined): void => {
    setAnswers(current => {
      const next = { ...current };

      if (value) {
        next[fieldId] = value;
      } else {
        delete next[fieldId];
      }

      return next;
    });
    if (fieldErrors[fieldId] && hasAnswerValue(value)) {
      setFieldErrors(current => {
        const next = { ...current };

        delete next[fieldId];

        return next;
      });
    }
  };
  const renderField = (field: InteractionField): React.JSX.Element => {
    const answer = answers[field.fieldId];
    const fieldError = fieldErrors[field.fieldId];
    const errorId = `${request.interactionId}-${field.fieldId}-error`;

    if (field.type === 'single-select') {
      return <fieldset key={field.fieldId} className='interaction-field' disabled={readonly || submitting} aria-describedby={fieldError ? errorId : undefined}>
        <legend>{field.label}{field.required ? ' *' : ''}</legend>
        {field.description && <p>{field.description}</p>}
        <div className='interaction-options'>{field.options.map(option => <label key={option.id} className='interaction-option'>
          <input ref={option === field.options[0] ? setFieldRef(field.fieldId) : undefined} type='radio' name={`${request.interactionId}-${field.fieldId}`} aria-invalid={fieldError ? true : undefined} checked={answer?.kind === 'option' && answer.optionId === option.id} onChange={() => setAnswer(field.fieldId, { kind: 'option', optionId: option.id })} />
          <span className='interaction-option-copy'><strong>{option.label}</strong>{option.recommended && <small className='interaction-recommendation'>{t('chat:interactionCard.suggestion')}</small>}{option.description && <small className='interaction-option-description'>{option.description}</small>}</span>
        </label>)}</div>
        {field.allowCustom && <label className='interaction-custom-answer'>{t('chat:interactionCard.customAnswer')}<input value={answer?.kind === 'custom' ? answer.value : ''} maxLength={4000} onChange={event => setAnswer(field.fieldId, event.target.value ? { kind: 'custom', value: event.target.value } : undefined)} /></label>}
        {fieldError && <p className='interaction-error' id={errorId} role='alert'>{fieldError}</p>}
      </fieldset>;
    }
    if (field.type === 'multi-select') {
      const selected = answer?.kind === 'options' ? answer.optionIds : [];

      return <fieldset key={field.fieldId} className='interaction-field' disabled={readonly || submitting} aria-describedby={fieldError ? errorId : undefined}>
        <legend>{field.label}{field.required ? ' *' : ''}</legend>
        {field.description && <p>{field.description}</p>}
        <div className='interaction-options'>{field.options.map(option => <label key={option.id} className='interaction-option'>
          <input ref={option === field.options[0] ? setFieldRef(field.fieldId) : undefined} type='checkbox' aria-invalid={fieldError ? true : undefined} checked={selected.includes(option.id)} onChange={event => setAnswer(field.fieldId, { kind: 'options', optionIds: event.target.checked ? [...selected, option.id] : selected.filter(id => id !== option.id) })} />
          <span className='interaction-option-copy'><strong>{option.label}</strong>{option.recommended && <small className='interaction-recommendation'>{t('chat:interactionCard.suggestion')}</small>}{option.description && <small className='interaction-option-description'>{option.description}</small>}</span>
        </label>)}</div>
        {field.allowCustom && <label className='interaction-custom-answer'>{t('chat:interactionCard.supplementaryAnswer')}<input value={answer?.kind === 'custom' ? answer.value : ''} maxLength={4000} onChange={event => setAnswer(field.fieldId, event.target.value ? { kind: 'custom', value: event.target.value } : selected.length ? { kind: 'options', optionIds: selected } : undefined)} /></label>}
        {fieldError && <p className='interaction-error' id={errorId} role='alert'>{fieldError}</p>}
      </fieldset>;
    }
    if (field.type === 'boolean') {
      return <fieldset key={field.fieldId} className='interaction-field' disabled={readonly || submitting} aria-describedby={fieldError ? errorId : undefined}><legend>{field.label}{field.required ? ' *' : ''}</legend>
        <label className='interaction-option'><input ref={setFieldRef(field.fieldId)} type='checkbox' aria-invalid={fieldError ? true : undefined} checked={answer?.kind === 'boolean' && answer.value} onChange={event => setAnswer(field.fieldId, { kind: 'boolean', value: event.target.checked })} />{field.description ?? t('chat:interactionCard.yes')}</label>
        {fieldError && <p className='interaction-error' id={errorId} role='alert'>{fieldError}</p>}
      </fieldset>;
    }
    if (field.type === 'number') {
      return <label key={field.fieldId} className='interaction-field'><span>{field.label}{field.required ? ' *' : ''}</span>{field.description && <small>{field.description}</small>}{fieldError && <small className='interaction-error' id={errorId} role='alert'>{fieldError}</small>}
        <input ref={setFieldRef(field.fieldId)} type='number' aria-invalid={fieldError ? true : undefined} aria-describedby={fieldError ? errorId : undefined} min={field.min} max={field.max} step={field.step} disabled={readonly || submitting} value={answer?.kind === 'number' ? answer.value : ''} onChange={event => setAnswer(field.fieldId, event.target.value === '' ? undefined : { kind: 'number', value: Number(event.target.value) })} />
      </label>;
    }
    const maxLength = field.maxLength;
    const text = readTextAnswer(answer);

    return <label key={field.fieldId} className='interaction-field'><span>{field.label}{field.required ? ' *' : ''}</span>{field.description && <small>{field.description}</small>}{fieldError && <small className='interaction-error' id={errorId} role='alert'>{fieldError}</small>}
      {field.type === 'text' && maxLength !== undefined && maxLength <= 300
        ? <input ref={setFieldRef(field.fieldId)} disabled={readonly || submitting} aria-invalid={fieldError ? true : undefined} aria-describedby={fieldError ? errorId : undefined} maxLength={maxLength} value={text} onChange={event => setAnswer(field.fieldId, event.target.value ? { kind: 'text', value: event.target.value } : undefined)} />
        : <textarea ref={setFieldRef(field.fieldId)} disabled={readonly || submitting} aria-invalid={fieldError ? true : undefined} aria-describedby={fieldError ? errorId : undefined} maxLength={maxLength} rows={3} value={text} onChange={event => setAnswer(field.fieldId, event.target.value ? { kind: 'text', value: event.target.value } : undefined)} />}
    </label>;
  };

  return <section className={`interaction-card is-${state}`} aria-label={t('chat:interactionCard.creationDemandProblem')}>
    <header className='interaction-card-heading'><div><strong>{request.title}</strong>{request.description && <p>{request.description}</p>}</div><span className={`interaction-state is-${state}`} role='status'>{state === 'pending' ? t('chat:conversationMenu.toBeReplied') : state === 'answered' ? t('chat:interactionCard.submitted2') : state === 'canceled' ? t('chat:conversationMenu.canceled') : t('chat:interactionCard.updated')}</span></header>
    {state === 'pending'
      ? <div className='interaction-fields'>{request.pages.flatMap(page => page.fields).map(renderField)}</div>
      : response?.action === 'submit' ? <div className='interaction-confirmation'>
        <section><h4>{t('chat:interactionCard.confirmedSelection')}</h4><dl className='interaction-answer-status'>
          {response.answers.map(answer => {
            const field = request.pages.flatMap(page => page.fields).find(candidate => candidate.fieldId === answer.fieldId);

            return field ? <div key={answer.fieldId}><dt>{field.label}</dt><dd>{displayAnswer(field, answer.value)}</dd></div> : null;
          })}
        </dl></section>
      </div> : null}
    {error && <p className='interaction-error' role='alert'>{error}</p>}
    {!readonly && <footer className='interaction-actions'>
      <button type='button' className='interaction-primary' disabled={submitting} onClick={() => { void send('submit'); }}><Icon name='check' size={14} />{submitting ? t('chat:interactionCard.submitting') : t('chat:interactionCard.confirm')}</button>
      <button type='button' disabled={submitting} onClick={() => { void send('cancel'); }}>{t('chat:interactionCard.cancelTask')}</button>
    </footer>}
    {readonly && error && response && <footer className='interaction-actions'><button type='button' className='interaction-primary' disabled={submitting} onClick={() => { void send(response.action, response); }}>{submitting ? t('chat:interactionCard.retrying') : t('chat:interactionCard.retryToContinue')}</button></footer>}
  </section>;
}
