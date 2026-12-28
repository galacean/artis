import type { ChatMessageRecord, CreativeSessionSnapshot, InteractionResponse, RunTask } from '@galacean/artis-app-protocol';
import type { ProviderProfileSummary, RuntimeListResponse } from '@galacean/artis-app-protocol';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { ProductBrandImage } from '../../components/product-brand-image';
import { Icon } from '../../components/icon';
import { AssistantMessage } from './assistant-message';
import { ChatMessageRail } from './chat-message-rail';
import { RunRecoveryCard } from './run-recovery-card';
import { UserMessage } from './user-message';
import { endsWithSubmittedReply } from './model/interaction-replies';
import { resolveAssistantIdentity } from './model/assistant-identity';

type ChatLogProps = {
  onLocateWork?: (itemIds: string[]) => boolean;
  daemonError?: string;
  interrupted: boolean;
  loading: boolean;
  hasOlderMessages?: boolean;
  olderMessagesLoading?: boolean;
  onLoadOlderMessages?: () => Promise<void>;
  messages: ChatMessageRecord[];
  creativeSessions?: CreativeSessionSnapshot[];
  onSubmitInteractionResponse?: (interactionId: string, response: InteractionResponse) => Promise<void>;
  onSendSuggestedAction?: (message: string, task?: RunTask) => Promise<void>;
  suggestedActionsDisabled?: boolean;
  projectId?: string;
  onReconnect: () => void;
  proposalReview?: { node: ReactNode; retryable: boolean; runId: string };
  providerProfiles?: ProviderProfileSummary[];
  runtimes?: RuntimeListResponse['runtimes'];
  sendToken?: number;
  historyOpen?: boolean;
  canvasReady?: boolean;
}

function retryMessageBefore (messages: ChatMessageRecord[], index: number): string | undefined {
  const previousUserMessage = messages.slice(0, index).findLast(message => message.role === 'user');

  if (!previousUserMessage || previousUserMessage.annotations || (previousUserMessage.attachments?.length ?? 0) > 0 || (previousUserMessage.canvasElementIds?.length ?? 0) > 0) {
    return undefined;
  }

  return previousUserMessage.content;
}

export function ChatLog ({ onLocateWork, daemonError, interrupted, loading, hasOlderMessages = false, olderMessagesLoading = false, onLoadOlderMessages, messages, creativeSessions = [], onSubmitInteractionResponse, onSendSuggestedAction, suggestedActionsDisabled = false, projectId, onReconnect, proposalReview, providerProfiles = [], runtimes = [], sendToken = 0, historyOpen = false, canvasReady = false }: ChatLogProps): React.JSX.Element {
  useLocale();
  const logRef = useRef<HTMLDivElement>(null);
  const pinnedToBottomRef = useRef(true);
  const initialisedRef = useRef(false);
  const previousSendTokenRef = useRef(sendToken);
  const anchorActiveRef = useRef(false);
  const anchorUserPositionRef = useRef<number | undefined>(undefined);
  const [scrolledFromBottom, setScrolledFromBottom] = useState(false);
  const [tailHeight, setTailHeight] = useState(0);
  const updateScrollState = (node: HTMLDivElement): void => {
    const distance = Math.max(0, node.scrollHeight - node.scrollTop - node.clientHeight);

    if (distance < 80) {
      pinnedToBottomRef.current = true;
    } else if (distance >= 80) {
      pinnedToBottomRef.current = false;
    }
    setScrolledFromBottom(distance >= 120);
  };

  useEffect(() => {
    const log = logRef.current;

    if (!log) {
      return;
    }
    if (!initialisedRef.current && !loading) {
      initialisedRef.current = true;
      log.scrollTop = log.scrollHeight;
      updateScrollState(log);

      return;
    }
    if (previousSendTokenRef.current !== sendToken) {
      previousSendTokenRef.current = sendToken;
      anchorActiveRef.current = false;
      anchorUserPositionRef.current = undefined;
      pinnedToBottomRef.current = true;
      setScrolledFromBottom(false);
      setTailHeight(0);
      log.scrollTop = log.scrollHeight;
      requestAnimationFrame(() => {
        const el = logRef.current;

 if (el) {
          el.scrollTop = el.scrollHeight;
        }
      });

      return;
    }
    if (pinnedToBottomRef.current) {
      log.scrollTop = log.scrollHeight;
      updateScrollState(log);
    }
    setTailHeight(0);
  }, [loading, messages, proposalReview, sendToken]);
  useEffect(() => {
    initialisedRef.current = false;
    pinnedToBottomRef.current = true;
    anchorActiveRef.current = false;
    anchorUserPositionRef.current = undefined;
    previousSendTokenRef.current = sendToken;
    setScrolledFromBottom(false);
  }, [messages.length > 0 ? messages[0]?.conversationId : 'empty']);
  const jumpToLatest = (): void => {
    const log = logRef.current;

    if (!log) {
      return;
    }
    anchorActiveRef.current = false;
    pinnedToBottomRef.current = true;
    log.scrollTo({ top: log.scrollHeight, behavior: 'smooth' });
    setScrolledFromBottom(false);
  };
  const loadOlder = async (): Promise<void> => {
    const log = logRef.current;

    if (!log || !onLoadOlderMessages) {
      return;
    }
    const previousHeight = log.scrollHeight;
    const previousTop = log.scrollTop;

    pinnedToBottomRef.current = false;
    await onLoadOlderMessages();
    requestAnimationFrame(() => {
      if (logRef.current === log) {
        log.scrollTop = previousTop + log.scrollHeight - previousHeight;
        updateScrollState(log);
      }
    });
  };
  const proposalMessageIndex = proposalReview
    ? messages.findLastIndex(message => message.role === 'assistant' && message.runId === proposalReview.runId)
    : -1;

  return (
    <div className='chat-log-wrap'>
      <div ref={logRef} className={`chat-log${messages.length === 0 ? ' is-empty' : ''}`} onScroll={event => {
        const node = event.currentTarget;

 if (node.scrollTop < node.scrollHeight - node.clientHeight - 80) {
          anchorActiveRef.current = false;
        } updateScrollState(node);
      }}>
        {loading ? <div className='chat-loading' aria-live='polite'><span className='chat-loading-line is-short' /><span className='chat-loading-line' /><span className='sr-only'>{t('chat:chatLog.resumingConversation')}</span></div> : messages.length === 0 ? <div className='chat-empty-state'><ProductBrandImage variant='mark' alt='' /><h2>{t('chat:chatLog.whatDoYouWantToDoToday')}</h2></div> : null}
        <div className='chat-message-list'>
          {hasOlderMessages && <button className='chat-load-history' type='button' disabled={olderMessagesLoading} onClick={() => { void loadOlder(); }}><Icon name='chevron-up' size={14} />{olderMessagesLoading ? t('chat:chatLog.loading') : t('chat:chatLog.loadEarlierMessages')}</button>}
          {messages.map((message, index) => message.role === 'user'
            ? <UserMessage key={message.id} message={message} projectId={projectId} />
            : <AssistantMessage onLocateWork={onLocateWork} key={message.id} message={message} projectId={projectId} providerProfiles={providerProfiles} runtimes={runtimes} canvasReady={canvasReady} creativeSessions={creativeSessions} onSubmitInteractionResponse={onSubmitInteractionResponse} onSendSuggestedAction={onSendSuggestedAction} retryMessage={retryMessageBefore(messages, index)} suggestedActionsDisabled={suggestedActionsDisabled} showIdentity={index === 0 || messages[index - 1]?.role !== 'assistant' || endsWithSubmittedReply(messages[index - 1], creativeSessions) || resolveAssistantIdentity(messages[index - 1], providerProfiles, runtimes).displayName !== resolveAssistantIdentity(message, providerProfiles, runtimes).displayName} proposalReview={index === proposalMessageIndex && (proposalReview?.retryable || !['suspended', 'completed', 'failed', 'canceled'].includes(message.runStatus ?? '')) ? proposalReview?.node : undefined} />)}
          {interrupted && <RunRecoveryCard message={daemonError} onReconnect={onReconnect} />}
          <div className='chat-tail-spacer' style={{ height: `${tailHeight}px` }} aria-hidden='true' />
        </div>
      </div>
      {messages.length > 1 && <ChatMessageRail messages={messages} />}
      <button type='button' className={`jump-to-latest${scrolledFromBottom && !historyOpen ? ' is-visible' : ''}`} aria-label={t('chat:chatLog.backToLatest')} aria-hidden={!(scrolledFromBottom && !historyOpen)} tabIndex={scrolledFromBottom && !historyOpen ? 0 : -1} onClick={jumpToLatest}><Icon name='chevron-down' size={12} />{t('chat:chatLog.backToLatest')}</button>
    </div>
  );
}
