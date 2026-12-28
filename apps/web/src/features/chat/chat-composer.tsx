import { productConfig } from 'virtual:product-config';
import { useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import type { RunTask } from '@galacean/artis-app-protocol';
import { useModeContribution } from '../composer/use-mode-contribution';
import type { ModeContribution, ComposerMode } from '../composer/task-types';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { ToolbarIconMenu } from '../../components/ui';
import { dedupeCanvasElementRefs } from './model/canvas-element-reference';
import type { CanvasElementReference } from './model/canvas-element-reference';
import { ComposerShell, useComposerState } from '../composer';
import type { ExecutionControls } from '../composer';
import { useAnnotations } from '../annotations/session';
import { AnnotationList } from '../annotations/annotation-list';

export type ChatComposerProps = {
  active: boolean;
  canvasElementRefs: CanvasElementReference[];
  canSend: boolean;
  execution: ExecutionControls;
  onRemoveCanvasElementRef: (id: string) => void;
  conversationId?: string;
  composerMode: ComposerMode;
  slots: Record<string, ModeContribution>;
  beforeInput?: ReactNode;
  onCancel: () => void;
  onModeChange: (agentId: ComposerMode) => void;
  onSend: (message: string, files: File[], task?: RunTask) => Promise<void>;
}

export function ChatComposer (props: ChatComposerProps): React.JSX.Element {
  const annotations = useAnnotations();
  const locked = props.active || !!annotations?.sending;
  const slot = useModeContribution(props.composerMode, props.slots, locked, props.conversationId);
  const { modes, find, mode } = slot;

  useLocale();
  const TASK_TYPE_OPTIONS = modes.map(type => ({ value: type.id, label: type.label, icon: type.icon, tooltip: type.label }));
  const canvasElementRefs = useMemo(() => dedupeCanvasElementRefs(props.canvasElementRefs), [props.canvasElementRefs]);
  const annotated = !!annotations?.notes.length;
  const state = useComposerState({ enabled: props.canSend && !locked && slot.valid && !annotations?.editor, hasContext: canvasElementRefs.length > 0 || annotated });
  const scope = annotations?.key;
  const pending = annotations?.pending;
  const restored = useRef<{ scope: string; text: string } | undefined>(undefined);
  const { message, setMessage } = state;
  const task = useMemo<RunTask>(() => ({
    kind: 'agent', ...(slot.preferences ? { pluginPreferences: slot.preferences } : {}),
  }), [slot.preferences]);

  useEffect(() => {
    if (!scope) { return; }
    const previous = restored.current;

    if (previous?.scope !== scope) {
      const text = pending?.message ?? '';

      if (text || previous?.text && message === previous.text) { setMessage(text); }
      restored.current = { scope, text };
      if (text && text !== message) { return; }
    }
    if (!annotations?.confirmed || annotations.sending || annotations.editor || state.sending || !slot.valid) { return; }
    if (annotations.acknowledge(message, state.files, task)) {
      state.clear();
      slot.reset();
    } else {
      state.setError(t('chat:mark.previousDelivered'));
    }
  }, [scope, pending, message, setMessage, annotations, state, slot, task]);
  const submit = (): void => {
    void state.submit(async (message, files) => {
      const send = annotated ? annotations.submit : props.onSend;

      await send(message, files, task);
      slot.reset();
    }, { clearOn: annotated ? 'success' : 'start' });
  };
  const topSlot = canvasElementRefs.length > 0 && <div className='composer-canvas-refs'>
    {canvasElementRefs.map(ref => <span key={ref.id} className={ref.thumbnailURL ? 'composer-canvas-ref-chip has-thumb' : 'composer-canvas-ref-chip'}>
      {ref.thumbnailURL ? <img src={ref.thumbnailURL} alt={ref.name ?? ref.id} /> : <Icon name='appstore' />}
      <span className='composer-attachment-name'>{ref.name ?? ref.id}</span>
      <button type='button' disabled={!!annotations?.sending} aria-label={t('chat:chatComposer.removeReference', { value1: ref.name ?? ref.id })} onClick={() => props.onRemoveCanvasElementRef(ref.id)}><Icon name='close' /></button>
    </span>)}
  </div>;
  const action = props.active
    ? <button type='button' className='send-button stop' data-tooltip={t('canvas:canvasImageExpandToolbar.stop')} data-tooltip-pos='top' aria-label={t('chat:chatComposer.stopCurrentOperation')} onClick={() => { state.cancelSubmission(); props.onCancel(); }}><Icon name='stop' /></button>
    : <button type='button' className='send-button' data-tooltip={t('chat:chatComposer.send')} data-tooltip-pos='top' aria-label={t('chat:chatComposer.sendTo', { value1: productConfig.brand.name })} disabled={!state.canSubmit || state.sending} onClick={submit}><Icon name='send' /></button>;

  return <ComposerShell
    state={state}
    execution={props.execution}
    placeholder={props.execution.daemonOnline ? mode.placeholder || t('chat:chatComposer.askQuestionOrDescribeWhatYouWant', { value1: productConfig.brand.name }) : t('chat:chatComposer.connectingToLocalService')}
    disabled={!props.execution.daemonOnline || locked}
    attachmentDisabled={locked}
    variant='dock'
    topSlot={<><AnnotationList />{topSlot}{props.beforeInput}</>}
    leadingSlot={modes.length > 1 && <ToolbarIconMenu className='composer-agent-select' ariaLabel={t('chat:chatComposer.taskType')} value={mode.id} options={TASK_TYPE_OPTIONS} disabled={locked} onChange={value => props.onModeChange(find(value).id)} />}
    extraSlot={slot.controls}
    hasExtraSlot={Boolean(slot.controls)}
    action={action}
    onSubmit={submit}
    label={t('chat:chatComposer.messageTo', { value1: productConfig.brand.name })}
  />;
}
