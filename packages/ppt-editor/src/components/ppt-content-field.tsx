import type { ElementEditorMutation } from '@galacean/design-system/element-editor';
import { Input } from 'antd';
import { useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { readPPTMultilineText } from '../element-editing/text/multiline-text';
import { diffTextEdit } from '../inline-text/text-input';
import type { TextEdit } from '../inline-text/text-input';
import { replaceRangeText } from '../inline-text/text-range';
import type { PPTSvgInspectorTextAreaProps } from './ppt-svg-inspector-types';

type Draft = {
  base: string;
  text: string;
  edits: TextEdit[];
};

type ContentTextAreaProps = PPTSvgInspectorTextAreaProps & {
  onBeforeInput?: React.FormEventHandler<HTMLTextAreaElement>;
};

const DefaultTextArea = (props: ContentTextAreaProps) => <Input.TextArea {...props} />;

/** Edit the content of the selected element in the attribute panel. */
export function PPTContentField({
  element,
  onMutation,
  disabled,
  transientClasses,
  TextArea = DefaultTextArea,
  onInteractionEnd,
}: {
  element: Element;
  onMutation: (mutation: ElementEditorMutation) => void;
  disabled?: boolean;
  transientClasses?: Iterable<string>;
  TextArea?: ComponentType<ContentTextAreaProps>;
  onInteractionEnd: () => void;
}) {
  const [, refresh] = useState(0);
  const [pending, setDraft] = useState<Draft>();
  const [error, setError] = useState('');
  const inputRange = useRef<{ start: number; end: number } | undefined>(undefined);
  const read = () => readPPTMultilineText(element) ?? element.textContent ?? '';
  const text = pending?.text ?? read();
  const dirty = pending && pending.text !== pending.base;
  const finish = () => {
    setDraft(undefined);
    setError('');
    inputRange.current = undefined;
    onInteractionEnd();
  };
  const commit = () => {
    if (!dirty) {
      return finish();
    }
    if (pending.base !== read()) {
      return setError('文字已变化，请按 Esc 放弃草稿后重试');
    }
    try {
      const change = replaceRangeText(
        element,
        pending.base,
        text,
        pending.edits,
        transientClasses ? { transientClasses } : undefined,
      );

      if (!change) {
        return setError('无法修改文字');
      }
      const replay = (action: 'undo' | 'redo') => () => {
        change[action]();
        refresh(n => n + 1);
      };

      onMutation({ ...change, undo: replay('undo'), redo: replay('redo') });
      finish();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法修改文字');
    }
  };

  return (
    <div data-ppt-field-key="multilineText">
      <TextArea
        aria-label="文字"
        autoSize={{ minRows: 2, maxRows: 6 }}
        value={text}
        disabled={disabled}
        data-artis-style-draft={dirty ? 'pending' : 'clean'}
        aria-invalid={Boolean(error)}
        status={error ? 'error' : undefined}
        onBeforeInput={event => {
          const input = event.currentTarget;

          inputRange.current = {
            start: input.selectionStart,
            end: input.selectionEnd,
          };
        }}
        onChange={event => {
          const next = event.currentTarget.value;
          const edit = diffTextEdit(text, next, inputRange.current);

          inputRange.current = undefined;
          setDraft({
            base: pending?.base ?? text,
            text: next,
            edits: [...(pending?.edits ?? []), edit],
          });
          setError('');
        }}
        onBlur={commit}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) {
            return;
          }
          if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) {
            event.stopPropagation();
            event.preventDefault();
            if (event.key === 'Escape') {
              finish();
            } else {
              commit();
            }
          }
        }}
      />
      {error && <div role="alert">{error}</div>}
    </div>
  );
}
