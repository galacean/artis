import type { RefObject } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';

type ChatHeaderProps = {
  historyOpen: boolean;
  newConversationDisabled: boolean;
  onToggleHistory: () => void;
  onNewConversation: () => void;
  historyButtonRef?: RefObject<HTMLButtonElement | null>;
  projectTitle: string;
}

export function ChatHeader ({ historyOpen, newConversationDisabled, onToggleHistory, onNewConversation, historyButtonRef, projectTitle }: ChatHeaderProps): React.JSX.Element {
  useLocale();

  return (
    <header className='chat-header'>
      <div className='chat-header-title'>
        <strong title={projectTitle}>{projectTitle}</strong>
      </div>
      <div className='chat-header-actions'>
        <button type='button' className='icon-button conversation-new' data-tooltip={t('chat:chatHeader.newDialogue')} aria-label={t('chat:chatHeader.newDialogue')} disabled={newConversationDisabled} onClick={onNewConversation}><Icon name='plus' /></button>
        <button ref={historyButtonRef} type='button' className={`icon-button${historyOpen ? ' is-active' : ''}`} data-tooltip={t('chat:chatHeader.dialogueHistory')} aria-label={t('chat:chatHeader.dialogueHistory')} aria-expanded={historyOpen} onClick={onToggleHistory}><Icon name='comment' /></button>
      </div>
    </header>
  );
}
