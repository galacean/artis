import { useEffect, useState } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { MarkdownText } from '../shared/markdown';

export function ThinkingBlock ({ active, content, durationMs, nested = false }: { active: boolean; content: string; durationMs?: number; nested?: boolean }): React.JSX.Element {
  useLocale();
  const duration = durationMs === undefined ? undefined : durationMs < 1_000 ? t('chat:thinkingBlock.second') : t('chat:thinkingBlock.seconds', { value1: Math.max(1, Math.round(durationMs / 1_000)) });
  const [open, setOpen] = useState(active);

  useEffect(() => {
    if (active) {
      setOpen(true);
    }
  }, [active]);

  return (
    <div className={`thinking-block${active ? ' is-active' : ''}${nested ? ' is-nested' : ''}`}>
      <button type='button' className='thinking-summary' aria-expanded={open} onClick={() => {
        setOpen(value => !value);
      }}>
        <span className='thinking-state' aria-hidden='true'>{active ? <Icon name='spinner' /> : <Icon name='bulb' />}</span>
        <span className='thinking-label'>{active ? t('chat:thinkingBlock.thinking') : t('chat:thinkingBlock.thinking2', { value1: duration ? ` · ${duration}` : '' })}</span>
        <Icon name='chevron-down' className={`thinking-chevron${open ? ' is-open' : ''}`} aria-hidden='true' />
      </button>
      <div hidden={!open} className={`thinking-disclosure${open ? ' is-open' : ''}`}><div className='thinking-copy'><MarkdownText muted>{content}</MarkdownText></div></div>
    </div>
  );
}
