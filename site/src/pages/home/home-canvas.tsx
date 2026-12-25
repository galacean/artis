import { Icon } from '@galacean/docs-site';
import { useLayoutEffect, useRef } from 'react';
import { useHomeCanvas } from './use-home-canvas';
import type { HomeCanvasMessages } from './home-canvas-scene';
import { getHomeCanvasDialogueMessages } from './home-canvas-dialogue';
import { artisAppHref } from '../../../site.config';

const homeChatPlaceholderImage = new URL('./home-agent-chat-placeholder.svg', import.meta.url).href;

export default function HomeCanvas({ messages }: { messages: HomeCanvasMessages }) {
  const {
    containerRef,
    status,
    reset,
    startDialogue,
    dialogueStarted,
    dialogueStatus,
    visibleMessageCount,
    typingVisible,
  } = useHomeCanvas(messages);
  const chatMessages = getHomeCanvasDialogueMessages(messages);
  const chatMessagesRef = useRef<HTMLOListElement>(null);
  const chatStatus = {
    idle: messages.homeAgentChatStatusIdle,
    understanding: messages.homeAgentChatStatusUnderstanding,
    suggesting: messages.homeAgentChatStatusSuggesting,
    applying: messages.homeAgentChatStatusApplying,
    applied: messages.homeAgentChatStatusApplied,
  }[dialogueStatus];

  useLayoutEffect(() => {
    const list = chatMessagesRef.current;

    if (!list) {
      return;
    }
    const scrollToLatest = (): void => {
      list.scrollTop = list.scrollHeight;
    };
    const observer = new MutationObserver(scrollToLatest);

    observer.observe(list, { childList: true });
    scrollToLatest();

    return () => observer.disconnect();
  }, [status]);

  return (
    <div className="home-canvas">
      <div className="home-live-caption">
        <span className="home-live-label">{messages.homeLiveStageLabel}</span>
        <span>{messages.homeLiveStageInstruction}</span>
        <div className="home-live-actions">
          {dialogueStatus === 'applied' && (
            <a className="home-agent-try" href={artisAppHref}>
              {messages.homeAgentTry} <Icon name="external" aria-hidden="true" />
            </a>
          )}
          <button
            className="home-canvas-reset"
            type="button"
            aria-label={messages.homeCanvasReset}
            title={messages.homeCanvasReset}
            disabled={status === 'loading'}
            onClick={reset}
          >
            <Icon name="refresh" />
          </button>
        </div>
      </div>
      <div className="home-live-layout" aria-busy={status === 'loading'}>
        <div className="home-canvas-scene">
          <div
            ref={containerRef}
            className="home-canvas-viewport"
            role="group"
            aria-label={messages.homeCanvasAriaLabel}
          />
        </div>
        <aside
          className={`home-agent-chat${status === 'loading' ? ' home-agent-chat-pending' : ''}`}
          aria-label={messages.homeAgentChatAriaLabel}
          aria-hidden={status === 'loading'}
        >
          {status !== 'loading' && (
            <>
              <header className="home-agent-chat-header">
                <h2 className="home-agent-chat-title">{messages.homeAgentChatTitle}</h2>
                <span className={`home-agent-chat-status home-agent-chat-status-${dialogueStatus}`}>
                  <span className="home-agent-chat-status-dot" aria-hidden="true" />
                  {chatStatus}
                </span>
              </header>
              <ol
                ref={chatMessagesRef}
                className="home-agent-chat-messages"
                aria-live="polite"
                aria-relevant="additions"
              >
                {visibleMessageCount === 0 && (
                  <li className="home-agent-chat-placeholder">
                    <svg className="home-agent-chat-placeholder-icon" viewBox="0 0 96 72" aria-hidden="true">
                      <use href={`${homeChatPlaceholderImage}#home-agent-chat-placeholder`} />
                    </svg>
                    {!dialogueStarted && (
                      <button className="home-agent-chat-start" type="button" disabled={status !== 'ready'} onClick={startDialogue}>
                        {messages.homeAgentChatStart}
                      </button>
                    )}
                  </li>
                )}
                {chatMessages.slice(0, visibleMessageCount).map((message, index) => (
                  <li
                    className={`home-agent-chat-message${message.speaker === 'agent' ? ' home-agent-chat-message-agent' : ' home-agent-chat-message-user'}${message.presentation === 'suggestion' ? ' home-agent-chat-message-suggestion' : ''}`}
                    key={index}
                  >
                    <div className="home-agent-chat-message-content">
                      <span className="home-agent-chat-role">{message.role}</span>
                      <div className="home-agent-chat-bubble">
                        <p>{message.text}</p>
                      </div>
                    </div>
                  </li>
                ))}
                {typingVisible && (
                  <li
                    className="home-agent-chat-message home-agent-chat-message-agent home-agent-chat-typing"
                    aria-label={messages.homeAgentChatStatusUnderstanding}
                  >
                    <span className="home-agent-chat-typing-bubble">
                      <i />
                      <i />
                      <i />
                    </span>
                  </li>
                )}
              </ol>
              {dialogueStarted && <p className="home-agent-chat-disclaimer">{messages.homeAgentChatDisclaimer}</p>}
            </>
          )}
        </aside>
        {status !== 'ready' && (
          <div className="home-canvas-status" role="status">
            {status === 'loading' ? messages.homeCanvasStatusLoading : messages.homeCanvasStatusError}
          </div>
        )}
      </div>
    </div>
  );
}
