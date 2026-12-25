import type { ConversationSummary, InteractionResponse, RunTask } from '@galacean/artis-app-protocol';
import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { productConfig } from 'virtual:product-config';
import type { ComposerMode } from '../composer/task-types';
import { translate as t, useLocale, LocalizedError } from '../../shared/i18n/react';
import { ChatComposer } from './chat-composer';
import type { ChatComposerProps } from './chat-composer';
import type { CanvasElementReference } from './model/canvas-element-reference';
import { ChatHeader } from './chat-header';
import { ChatLog } from './chat-log';
import { ConversationMenu } from './conversation-menu';
import { PinnedTodo } from './pinned-todo';
import { findLatestTodoSnapshot } from './model/todo-snapshot';
import type { AgentRunState } from './use-agent-run';
import type { ExecutionControls } from '../composer';
import './chat.css';
import './chat-activity.css';

type ChatPaneProps = {
  onLocateWork: (itemIds: string[]) => boolean;
  agent: AgentRunState;
  canSend: boolean;
  canvasElementRefs: CanvasElementReference[];
  conversations: ConversationSummary[];
  currentConversationId: string;
  switchBlocked: boolean;
  onDeleteConversation: (conversationId: string) => Promise<void>;
  onNewConversation: () => void;
  onRemoveCanvasElementRef: (id: string) => void;
  onSend: (message: string, files: File[], task?: RunTask) => Promise<void>;
  onSubmitInteractionResponse: (interactionId: string, response: InteractionResponse) => Promise<void>;
  composerMode: ComposerMode;
  composer?: import('../plugins/session').ComposerSlots;
  onModeChange: (agentId: ComposerMode) => void;
  canvasReady: boolean;
  onSwitchConversation: (conversationId: string) => void;
  proposalReview?: { node: ReactNode; retryable: boolean; runId: string };
  execution: ExecutionControls;
  projectTitle: string;
}

export function ChatPane (props: ChatPaneProps): React.JSX.Element {
  useLocale();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [localSendToken, setLocalSendToken] = useState(0);
  const historyButtonRef = useRef<HTMLButtonElement>(null);
  const active = props.agent.connectionState === 'connecting' || props.agent.connectionState === 'streaming' || props.agent.activeRun?.status === 'awaiting_command_result';
  const send: ChatComposerProps['onSend'] = async (message, files, task) => {
    setLocalSendToken(value => value + 1);
    await props.onSend(message, files, task);
  };
  const composer = props.composer?.({ active, canSend: props.canSend, onSend: send }) ?? { slots: {} };
  const closeHistory = useCallback(() => {
    setHistoryOpen(false); window.setTimeout(() => historyButtonRef.current?.focus(), 0);
  }, []);

  return (
    <section className='chat-pane' aria-label={t('chat:chatPane.conversation', { value1: productConfig.brand.name })}>
      <ChatHeader projectTitle={props.projectTitle} historyOpen={historyOpen} newConversationDisabled={props.switchBlocked} historyButtonRef={historyButtonRef} onToggleHistory={() => {
        setHistoryOpen(value => !value);
      }} onNewConversation={props.onNewConversation} />
      {historyOpen && <ConversationMenu active={active} switchBlocked={props.switchBlocked} currentRunStatus={active ? props.agent.activeRun?.status ?? 'running' : props.agent.activeRun?.status} conversations={props.conversations} currentConversationId={props.currentConversationId} onClose={closeHistory} onDelete={props.onDeleteConversation} onSwitchConversation={props.onSwitchConversation} />}
      <ChatLog onLocateWork={props.onLocateWork} hasOlderMessages={props.agent.hasOlderMessages} olderMessagesLoading={props.agent.olderMessagesLoading} onLoadOlderMessages={props.agent.loadOlderMessages} daemonError={props.agent.daemonError} historyOpen={historyOpen} interrupted={props.agent.connectionState === 'interrupted'} loading={props.agent.messagesLoading} messages={props.agent.messages} creativeSessions={props.agent.creativeSessions} onSubmitInteractionResponse={props.onSubmitInteractionResponse} onSendSuggestedAction={async (message, task) => {
        if (active || !props.canSend) {
          if (task?.kind === 'plugin') {
            throw new LocalizedError('app:workspace.generationTaskFailedToStartTryAgain');
          }

          return;
        }
        setLocalSendToken(value => value + 1);
        await props.onSend(message, [], task);
      }} suggestedActionsDisabled={active || !props.canSend} onReconnect={() => { void props.agent.reconnect(); }} canvasReady={props.canvasReady} projectId={props.agent.projectId} proposalReview={props.proposalReview} providerProfiles={props.execution.providerProfiles} runtimes={props.execution.runtimes} sendToken={localSendToken} />
      <div className='chat-bottom-stack'><PinnedTodo snapshot={findLatestTodoSnapshot(props.agent.messages)} /><ChatComposer conversationId={props.currentConversationId} active={active} canSend={props.canSend} canvasElementRefs={props.canvasElementRefs} execution={props.execution} composerMode={props.composerMode} {...composer} onModeChange={props.onModeChange} onCancel={() => { void props.agent.cancel(); }} onRemoveCanvasElementRef={props.onRemoveCanvasElementRef} onSend={send} /></div>
    </section>
  );
}
