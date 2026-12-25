import { Input } from 'antd';
import { useId, useState } from 'react';
import type { ReactNode, KeyboardEvent } from 'react';
import { validateNumericInput } from './html-style-input-validation';

export function HtmlStyleDraftInput ({
  label, value, placeholder, validate, onCommit, onInteractionEnd,
  step, min, max, prefix, suffix, readOnly = false, commitUnchanged = false, onCancel, multiline = false,
}: {
  label: string;
  value: string;
  placeholder?: string;
  validate: (value: string) => string | undefined;
  onCommit: (value: string) => void;
  onInteractionEnd: () => void;
  step?: number;
  min?: number;
  max?: number;
  prefix?: ReactNode;
  suffix?: string;
  readOnly?: boolean;
  commitUnchanged?: boolean;
  onCancel?: () => void;
  multiline?: boolean;
}) {
  const [draft, setDraft] = useState({ base: value, text: value, error: '' });
  const errorId = useId();

  // Only a changed external value resets a draft; an invalid blur retains it.
  if (draft.base !== value) {
    setDraft({ base: value, text: value, error: '' });
  }
  const commit = (text: string) => {
    const error = validate(text) ?? '';

    setDraft({ base: value, text, error });
    if (!error && (text !== value || commitUnchanged)) {
      onCommit(text);
    }
  };

  const shared = {
    'aria-label': label,
    'aria-invalid': Boolean(draft.error),
    'aria-describedby': draft.error ? errorId : undefined,
    placeholder, readOnly, value: draft.text,
    onChange: (event: { currentTarget: { value: string } }) => setDraft({ base: value, text: event.currentTarget.value, error: '' }),
    onBlur: () => { if (draft.text !== value) {commit(draft.text);} onInteractionEnd(); },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        setDraft({ base: value, text: value, error: '' }); onCancel?.(); onInteractionEnd();
      } else if (event.key === 'Enter' && (!multiline || event.ctrlKey || event.metaKey)) {
        event.preventDefault(); event.stopPropagation(); commit(draft.text); onInteractionEnd();
      } else if (!readOnly && step !== undefined && (event.key === 'ArrowUp' || event.key === 'ArrowDown') && !validateNumericInput(draft.text)) {
        event.preventDefault();
        const next = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Number(draft.text || 0) + (event.key === 'ArrowUp' ? step : -step)));

        commit(String(Number(next.toFixed(6))));
      }
    },
  };

  return (
    <div
      className="artis-ds-ui-html-style-input-group"
      data-invalid={Boolean(draft.error)}
      data-artis-style-draft={draft.text !== value || draft.error ? 'pending' : 'clean'}
    >
      {multiline ? <Input.TextArea {...shared} autoSize={{ minRows: 2, maxRows: 6 }} /> : <Input
        {...shared}
        role={step === undefined ? undefined : 'spinbutton'}
        aria-valuenow={step !== undefined && draft.text.trim() && !validateNumericInput(draft.text) ? Number(draft.text) : undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        step={step}
        inputMode={step === undefined ? 'text' : 'decimal'}
        prefix={prefix}
        suffix={suffix}
      />}
      {draft.error ? <span id={errorId} role="alert">{draft.error}</span> : null}
    </div>
  );
}
