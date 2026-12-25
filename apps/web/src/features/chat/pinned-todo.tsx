import { useEffect, useState } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import type { TodoSnapshot } from './model/todo-snapshot';

export function PinnedTodo ({ snapshot }: { snapshot?: TodoSnapshot }): React.JSX.Element | null {
  useLocale();
  const [open, setOpen] = useState(false);
  const [manualKey, setManualKey] = useState<string>();
  const completed = snapshot?.items.filter(item => item.status === 'completed').length ?? 0;
  const total = snapshot?.items.length ?? 0;
  const hasActive = Boolean(snapshot?.items.some(item => item.status === 'pending' || item.status === 'in_progress'));

  useEffect(() => {
    if (!snapshot) {
      setOpen(false); setManualKey(undefined);

 return;
    }
    if (manualKey !== snapshot.key) {
      setOpen(hasActive);
    }
  }, [hasActive, manualKey, snapshot]);
  if (!snapshot) {
    return null;
  }

  return <section className={`pinned-todo${open ? ' is-open' : ''}`}>
    <button type='button' className='pinned-todo-summary' aria-expanded={open} onClick={() => {
      setManualKey(snapshot.key); setOpen(value => !value);
    }}><span className='pinned-todo-icon'><Icon name='unordered-list' /></span><strong>TODOS {completed}/{total}</strong><span className='pinned-todo-state'>{completed === total ? t('chat:pinnedTodo.complete') : hasActive ? t('chat:conversationMenu.inProgress') : t('chat:pinnedTodo.toBeProcessed')}</span><Icon name='chevron-down' className={`pinned-todo-chevron${open ? ' is-open' : ''}`} /></button>
    <div hidden={!open} className={`pinned-todo-disclosure${open ? ' is-open' : ''}`}><ul>{snapshot.items.map((item, index) => <li key={`${item.content}-${index}`} className={`is-${item.status}`}><span className='pinned-todo-item-icon'>{item.status === 'completed' ? <Icon name='check' /> : item.status === 'in_progress' ? <Icon name='spinner' /> : item.status === 'stopped' ? <Icon name='exclamation' /> : <Icon name='border' />}</span><span>{item.status === 'in_progress' && item.activeForm ? item.activeForm : item.content}</span></li>)}</ul></div>
  </section>;
}
