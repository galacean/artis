import type { ChatMessageRecord } from '@galacean/artis-app-protocol';
import { translate as t, useLocale } from '../../shared/i18n/react';

export function ChatMessageRail ({ messages }: { messages: ChatMessageRecord[] }): React.JSX.Element {
  useLocale();
  const turns = messages.filter(message => message.role === 'user');

  if (turns.length < 2) {
    return <></>;
  }

  return (
    <nav className='chat-message-rail' aria-label={t('chat:chatMessageRail.messageNavigation')}>
      {turns.map(message => <a key={message.id} href={`#turn-${message.id}`} data-tooltip={message.content} data-tooltip-pos='left' aria-label={t('chat:chatMessageRail.jumpToMessage', { value1: message.content })} onClick={event => {
        event.preventDefault();
        const target = document.getElementById(`turn-${message.id}`);

        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        target?.classList.add('is-rail-highlighted');
        window.setTimeout(() => target?.classList.remove('is-rail-highlighted'), 900);
      }} />)}
    </nav>
  );
}
