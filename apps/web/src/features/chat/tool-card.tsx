import { useState } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { presentTool } from './model/tool-presentation';
import { CodeBlock } from '../shared/code-highlight';

function formatted (value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  try {
    return JSON.stringify(sanitizeValue(value), null, 2) ?? t('chat:toolCard.none');
  } catch {
    return t('chat:toolCard.unableToDisplay');
  }
}

function sanitizeValue (value: unknown, key = '', seen = new WeakSet<object>(), depth = 0): unknown {
  if (depth > 5) {
    return t('chat:toolCard.truncated');
  }
  if (typeof value === 'string' && /^(?:filePath|file_path|path|filename)$/i.test(key)) {
    return value.replace(/\\/g, '/').split('/').filter(Boolean).at(-1) ?? value;
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return t('chat:toolCard.circularReference');
  }
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map(item => sanitizeValue(item, '', seen, depth + 1));
  }

  return Object.fromEntries(Object.entries(value).map(([entryKey, entryValue]) => [entryKey, sanitizeValue(entryValue, entryKey, seen, depth + 1)]));
}

export function ToolCard ({ name, input, result, isError, timeline = false }: { name: string; input: unknown; result?: unknown; isError?: boolean; timeline?: boolean }): React.JSX.Element {
  useLocale();
  const [open, setOpen] = useState(false);
  const presentation = presentTool(t, name, input, result, Boolean(isError));

  return (
    <div className={`tool-card${isError ? ' is-error' : ''}${timeline ? ' is-timeline' : ''}`}>
      <button type='button' className='tool-summary' aria-expanded={open} onClick={() => {
        setOpen(value => !value);
      }}>
        <span className='tool-state-icon' aria-hidden='true'><Icon name='code' /></span>
        <span className='tool-label'>{presentation.summary}</span>
        <span className='tool-state' aria-hidden='true'>{result === undefined ? <Icon name='spinner' /> : isError ? <Icon name='close-circle' /> : <Icon name='check-circle' />}</span>
        <Icon name='chevron-down' className={`tool-chevron${open ? ' is-open' : ''}`} aria-hidden='true' />
      </button>
      <div hidden={!open} className={`tool-disclosure${open ? ' is-open' : ''}`}>{open && <div className='tool-detail'><label>{t('chat:toolCard.input')}</label><CodeBlock className='tool-code' code={formatted(input)} language='json' />{result !== undefined && <><label>{t('chat:toolCard.result')}</label><CodeBlock className='tool-code' code={formatted(result)} language='json' /></>}</div>}</div>
    </div>
  );
}
