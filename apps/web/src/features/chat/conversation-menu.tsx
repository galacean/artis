import type { ConversationSummary, RunStatus } from '@galacean/artis-app-protocol';
import { useRef, useState } from 'react';
import { translate as t, displayConversationTitle, useLocale } from '../../shared/i18n/react';
import type { StaticTranslationKey } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { ConfirmDialog } from '../../components/confirm-dialog';
import { useUIDismissible } from '../../components/ui';
import { chatDateLabel } from './chat-view-model';

type ConversationMenuProps = {
  active: boolean;
  switchBlocked: boolean;
  currentRunStatus?: RunStatus;
  conversations: ConversationSummary[];
  currentConversationId: string;
  onClose: () => void;
  onDelete: (conversationId: string) => Promise<void>;
  onSwitchConversation: (conversationId: string) => void;
}

const STATUS_KEYS: Record<RunStatus, StaticTranslationKey> = {
  queued: 'chat:conversationMenu.queuingUp',
  running: 'chat:conversationMenu.inProgress',
  awaiting_command_result: 'chat:conversationMenu.inProgress',
  suspended: 'chat:conversationMenu.toBeReplied',
  completed: 'chat:conversationMenu.completed',
  failed: 'chat:conversationMenu.failure',
  canceled: 'chat:conversationMenu.canceled',
};

export function ConversationMenu ({ active, switchBlocked, currentRunStatus, conversations, currentConversationId, onClose, onDelete, onSwitchConversation }: ConversationMenuProps): React.JSX.Element {
  const locale = useLocale();
  const menuRef = useRef<HTMLDivElement>(null);
  const [pendingDelete, setPendingDelete] = useState<ConversationSummary>();

  useUIDismissible({
    open: true,
    onDismiss: onClose,
    insideRefs: [menuRef],
    outsideEvent: 'pointerdown',
    escapeCapture: false,
    preventEscapeDefault: false,
    allowOutsideDismiss: event => !(event.target as HTMLElement | null)?.closest('.modal-backdrop'),
  });

  const confirmDelete = async (): Promise<void> => {
    if (!pendingDelete) {
      return;
    }
    const conversationId = pendingDelete.id;

    setPendingDelete(undefined);
    await onDelete(conversationId);
  };

  return (
    <div ref={menuRef} className='conversation-menu' role='dialog' aria-label={t('chat:chatHeader.dialogueHistory')}>
      <div className='conversation-menu-head'>
        <strong>{t('chat:chatHeader.dialogueHistory')}</strong><span>{conversations.length}</span>
      </div>
      <div className='conversation-list'>
        {conversations.map(conversation => {
          const status = conversation.id === currentConversationId ? currentRunStatus ?? conversation.runStatus : conversation.runStatus;

          return (
          <div key={conversation.id} className={`conversation-item${conversation.id === currentConversationId ? ' is-current' : ''}`}>
            <button type='button' className='conversation-select' disabled={switchBlocked && conversation.id !== currentConversationId} onClick={() => {
              onClose(); onSwitchConversation(conversation.id);
            }}>
              <span className='conversation-copy'><strong>{displayConversationTitle(conversation, t)}</strong><small>{status && <><span className={`conversation-status is-${status}`}>{t(STATUS_KEYS[status])}</span> · </>}{t('chat:count', { count: conversation.messageCount })} · {chatDateLabel(conversation.updatedAt, locale)}</small></span>
            </button>
            <button type='button' className='conversation-delete' title={t('chat:conversationMenu.deleteConversation')} aria-label={t('chat:conversationMenu.delete', { value1: displayConversationTitle(conversation, t) })} disabled={active && conversation.id === currentConversationId} onClick={() => {
              setPendingDelete(conversation);
            }}><Icon name='trash' /></button>
          </div>
          );
        })}
        {conversations.length === 0 && <p className='conversation-empty'>{t('chat:conversationMenu.noDialogue')}</p>}
      </div>
      {pendingDelete && (
        <ConfirmDialog
          testId='conversation-delete-confirm'
          title={t('common:delete.confirm', { title: displayConversationTitle(pendingDelete, t) })}
          description={t('chat:conversationMenu.thisOperationCannotBeUndone')}
          onCancel={() => {
            setPendingDelete(undefined);
          }}
          onConfirm={() => { void confirmDelete(); }}
        />
      )}
    </div>
  );
}
