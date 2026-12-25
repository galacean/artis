import { Input } from 'antd';
import { useState } from 'react';
import type { ComponentType } from 'react';
import type { PPTSvgInspectorTextAreaProps } from './ppt-svg-inspector-types';

const DefaultTextArea = (props: PPTSvgInspectorTextAreaProps) => <Input.TextArea {...props} />;

export function PPTSvgTextField({
  label = '文字',
  value,
  onChange,
  onInteractionEnd,
  onCancel,
  disabled,
  commitOnBlur = false,
  invalid,
  placeholder,
  TextArea = DefaultTextArea,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  onInteractionEnd: () => void;
  onCancel: () => void;
  disabled: boolean;
  commitOnBlur?: boolean;
  invalid?: boolean;
  placeholder?: string;
  TextArea?: ComponentType<PPTSvgInspectorTextAreaProps>;
}) {
  const [draft, setDraft] = useState({ base: value, text: value });

  if (draft.base !== value) {
    setDraft({ base: value, text: value });
  }
  const pending = draft.text !== value;
  const commit = () => {
    if (pending) {
      onChange(draft.text);
    }
    onInteractionEnd();
  };

  return (
    <TextArea
      aria-label={label}
      aria-invalid={invalid}
      status={invalid ? 'error' : undefined}
      autoSize={commitOnBlur ? { minRows: 2, maxRows: 6 } : { minRows: 1, maxRows: 4 }}
      value={draft.text}
      disabled={disabled}
      placeholder={placeholder}
      data-artis-style-draft={pending ? 'pending' : 'clean'}
      onChange={event => {
        const text = event.currentTarget.value;

        setDraft({ base: value, text });
        if (!commitOnBlur) {
          onChange(text);
        }
      }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) {
          return;
        }
        if (event.key === 'Escape' && (pending || commitOnBlur)) {
          event.preventDefault();
          event.stopPropagation();
          setDraft({ base: value, text: value });
          onCancel();
          onInteractionEnd();
        } else if (commitOnBlur && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          event.stopPropagation();
          commit();
        }
      }}
      onBlur={commitOnBlur ? commit : onInteractionEnd}
    />
  );
}
