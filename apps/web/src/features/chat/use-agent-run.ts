import { useEffect, useRef, useState } from 'react';
import type { SetStateAction } from 'react';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type {
  CanvasCommandProposal,
  CanvasCommandResult,
  CanvasContextUpdate,
} from '@galacean/artis-agent-sdk/protocol';
import { canonicalSerialize } from '@galacean/artis-app-protocol';
import type {
  ChatMessageRecord,
  AssetAttachment,
  AgentRuntimeModelSelection,
  CanvasExportResult,
  CanvasRenderResult,
  RunRecord,
  AgentId,
  RunTask,
  RunSSEEvent,
  CreativeSessionSnapshot,
  InteractionResponse,
  InteractionResponseSubmission,
  CreativeInteractionSnapshot,
} from '@galacean/artis-app-protocol';
import { LocalizedError, getLocale, useDisplayMessage, localizedMessage } from '../../shared/i18n/react';
import { requestId } from '../../shared/request-id';
import type { CanvasProposalCapture, CanvasRunCapture } from '../canvas/canvas-session';
import { AppClient, AppRequestError } from '../../shared/api/app-client';
import { ProjectGoneError } from '../../shared/project-gone';
import { finalizeActiveAssistantMessagesOnStop } from './model/build-assistant-turn';

export type RunConnectionState = 'idle' | 'connecting' | 'streaming' | 'interrupted' | 'suspended' | 'completed' | 'failed' | 'canceled'
export type ChatMessage = ChatMessageRecord

export type AgentRunState = {
  activeRun?: RunRecord;
  connectionState: RunConnectionState;
  daemonError?: string;
  messages: ChatMessage[];
  creativeSessions: CreativeSessionSnapshot[];
  messagesLoading: boolean;
  hasOlderMessages: boolean;
  olderMessagesLoading: boolean;
  loadOlderMessages: () => Promise<void>;
  proposal?: CanvasCommandProposal;
  projectId: string;
  cancel: () => Promise<void>;
  reconnect: () => Promise<void>;
  recoverRequest: (clientRequestId: string) => Promise<boolean>;
  refreshMessages: () => Promise<void>;
  submitInteractionResponse: (interactionId: string, response: InteractionResponse, capture?: CanvasRunCapture) => Promise<void>;
  send: (message: string, runtimeId: string, capture: CanvasRunCapture, modelConfigRef?: string, runtimeModel?: AgentRuntimeModelSelection, attachments?: AssetAttachment[], canvasElementIds?: string[], agentId?: AgentId, task?: RunTask, batch?: { annotations: import('@galacean/artis-app-protocol').CanvasAnnotations; requestId: string; preview?: string }) => Promise<boolean>;
  sendCanvasContext: (update: CanvasContextUpdate) => Promise<void>;
  sendCommandResult: (result: CanvasCommandResult, capture?: CanvasProposalCapture, proposalRunId?: string) => Promise<void>;
  sendCanvasRenderResult: (runId: string, result: CanvasRenderResult) => Promise<void>;
  sendCanvasExportResult: (runId: string, result: CanvasExportResult) => Promise<void>;
  conversationId: string;
}

const terminalStatuses = new Set(['suspended', 'completed', 'failed', 'canceled']);

function interactionCanvasCapture (capture?: CanvasRunCapture): InteractionResponseSubmission['canvasCapture'] {
  if (!capture) {
    return undefined;
  }

  return {
    canvasRevision: capture.canvasRevision,
    canvasVersion: capture.canvasVersion,
    canvasContentHash: capture.contentHash,
    canvasSnapshot: capture.snapshot,
  };
}

function interactionResponseForText (interaction: CreativeInteractionSnapshot, message: string, clientRequestId: string): InteractionResponse {
  const { request } = interaction;
  const base = {
    protocol: 'artis-interaction' as const,
    version: 1 as const,
    interactionId: request.interactionId,
    expectedInteractionVersion: request.interactionVersion,
    expectedBriefVersion: request.briefVersion,
    clientRequestId,
  };

  const fields = request.pages.flatMap(page => page.fields);

  if (fields.length === 1) {
    const field = fields[0];

    if (field.type === 'text' || field.type === 'textarea' || field.type === 'content-review') {
      return { ...base, action: 'submit', answers: [{ fieldId: field.fieldId, value: { kind: 'text', value: message } }] };
    }
    if ((field.type === 'single-select' || field.type === 'multi-select') && field.allowCustom) {
      return { ...base, action: 'submit', answers: [{ fieldId: field.fieldId, value: { kind: 'custom', value: message } }] };
    }
  }

  return { ...base, action: 'revise', message };
}

function pendingProposal (messages: ChatMessage[]): CanvasCommandProposal | undefined {
  const events = messages.flatMap(message => message.events).sort((left, right) => left.eventId - right.eventId);
  const resolved = new Set(events.flatMap(event => event.type === 'agent' && event.payload.type === 'tool_result' ? [event.payload.toolUseId] : []));

  return events.flatMap(event => event.type === 'agent' && event.payload.type === 'canvas_command_proposal' ? [event.payload.proposal] : [])
    .reverse().find(proposal => !resolved.has(proposal.proposalId));
}

function appendEvents (messages: ChatMessage[], incomingEvents: RunSSEEvent[]): ChatMessage[] {
  return messages.map(message => {
    const matchingEvents = incomingEvents.filter(event => event.runId === message.runId);

    if (matchingEvents.length === 0) {
      return message;
    }
    const previousLastEventId = message.events.at(-1)?.eventId ?? 0;
    const isOrdered = matchingEvents.every((event, index) => index === 0 || matchingEvents[index - 1].eventId < event.eventId) &&
      previousLastEventId < matchingEvents[0].eventId;
    let newEvents = matchingEvents;

    if (!isOrdered) {
      const knownEventIds = new Set(message.events.map(event => event.eventId));

      newEvents = matchingEvents.filter(event => {
        if (knownEventIds.has(event.eventId)) {
          return false;
        }
        knownEventIds.add(event.eventId);

        return true;
      });
    }

    if (newEvents.length === 0) {
      return message;
    }
    const events = [...message.events, ...newEvents];

    if (!isOrdered) {
      events.sort((left, right) => left.eventId - right.eventId);
    }
    const textDelta = newEvents.flatMap(event => event.type === 'agent' && event.payload.type === 'text_delta' ? [event.payload.delta] : []).join('');
    const content = !textDelta
      ? message.content
      : isOrdered
        ? (message.events.length === 0 ? '' : message.content) + textDelta
        : events.flatMap(event => event.type === 'agent' && event.payload.type === 'text_delta' ? [event.payload.delta] : []).join('');
    const latest = events.at(-1)!;

    return { ...message, events, content, lastRunEventId: Math.max(message.lastRunEventId ?? 0, latest.eventId), updatedAt: latest.occurredAt };
  });
}

export function useAgentRun (projectId: string, conversationId: string, enabled = true): AgentRunState {
  // Retrying a lost response must reuse the entire capture, including volatile
  // playback time and capturedAt, or the service detects an idempotency conflict.
  const lastAnnotated = useRef<{ signature: string; capture: CanvasRunCapture } | undefined>(undefined);
  const clientRef = useRef(new AppClient(undefined, projectId));
  const abortRef = useRef<AbortController | undefined>(undefined);
  const activeRunRef = useRef<RunRecord | undefined>(undefined);
  const cursorRef = useRef(0);
  const generationRef = useRef(0);
  const historyAbortRef = useRef<AbortController | undefined>(undefined);
  const historyExtendedRef = useRef(false);
  const olderLoadingRef = useRef(false);
  const messageRequestRef = useRef(0);
  const runActionRef = useRef(0);
  const interactionResponseIdsRef = useRef(new Map<string, string>());
  const identityRef = useRef({ projectId, conversationId });

  identityRef.current = { projectId, conversationId };
  const [activeRun, setActiveRun] = useState<RunRecord>();
  const [connectionState, setConnectionState] = useState<RunConnectionState>('idle');
  const [daemonError, setDaemonError] = useDisplayMessage();
  const [messages, setMessagesState] = useState<ChatMessage[]>([]);
  const [creativeSessions, setCreativeSessions] = useState<CreativeSessionSnapshot[]>([]);
  const messagesRef = useRef<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [nextBeforePosition, setNextBeforePosition] = useState<number>();
  const [olderMessagesLoading, setOlderMessagesLoading] = useState(false);
  const [proposal, setProposal] = useState<CanvasCommandProposal>();
  const client = clientRef.current;
  const isCurrentSession = (controller: AbortController | undefined): controller is AbortController => enabled && controller !== undefined &&
    !controller.signal.aborted && historyAbortRef.current === controller &&
    identityRef.current.projectId === projectId && identityRef.current.conversationId === conversationId;
  const setMessages = (update: SetStateAction<ChatMessage[]>): void => {
    const next = typeof update === 'function' ? update(messagesRef.current) : update;

    messagesRef.current = next;
    setMessagesState(next);
  };
  const refreshCreativeSessions = async (): Promise<void> => {
    const controller = historyAbortRef.current;

    if (!isCurrentSession(controller)) {
      return;
    }
    try {
      const result = await client.getCreativeSessions(projectId, conversationId, controller.signal);

      if (isCurrentSession(controller)) {
        setCreativeSessions(result.sessions);
      }
    } catch {
      return;
    }
  };

  const updateRun = (run?: RunRecord): void => {
    activeRunRef.current = run;
    if (run) {
      setActiveRun(run);
    } else {
      setActiveRun(undefined);
    }
  };
  const refreshMessages = async (includeRunHistory = false): Promise<void> => {
    if (!projectId || !conversationId) {
      return;
    }
    const controller = historyAbortRef.current;

    if (!isCurrentSession(controller)) {
      return;
    }
    const request = ++messageRequestRef.current;
    const response = await client.getMessages(projectId, conversationId, undefined, controller.signal, { includeRunHistory }).finally(() => {
      if (isCurrentSession(controller) && request === messageRequestRef.current) {
        setMessagesLoading(false);
      }
    });

    if (!isCurrentSession(controller) || request !== messageRequestRef.current) {
      return;
    }
    const merged = response.messages.map(message => {
      const current = messagesRef.current.find(existing => existing.id === message.id);

      return current && ((!includeRunHistory && current.events.length > 0) || (current.lastRunEventId ?? 0) > (message.lastRunEventId ?? 0))
        ? { ...message, content: current.content, events: current.events, lastRunEventId: current.lastRunEventId, updatedAt: current.updatedAt }
        : message;
    });

    setMessages(current => [
      ...(historyExtendedRef.current ? current.filter(message => message.conversationId === conversationId && message.position < (response.messages[0]?.position ?? 0) && !message.id.startsWith('optimistic-')) : []),
      ...merged,
    ]);
    if (!historyExtendedRef.current) {
      setNextBeforePosition(response.nextBeforePosition);
    }
    setProposal(pendingProposal(merged));
    void refreshCreativeSessions();
  };
  const loadOlderMessages = async (): Promise<void> => {
    if (nextBeforePosition === undefined || olderLoadingRef.current) {
      return;
    }
    const controller = historyAbortRef.current;

    if (!isCurrentSession(controller)) {
      return;
    }
    olderLoadingRef.current = true;
    setOlderMessagesLoading(true);
    try {
      const response = await client.getMessages(projectId, conversationId, nextBeforePosition, controller?.signal);

      if (!isCurrentSession(controller)) {
        return;
      }
      historyExtendedRef.current = true;
      setNextBeforePosition(response.nextBeforePosition);
      setMessages(current => {
        const existing = new Set(current.map(message => message.id));

        return [...response.messages.filter(message => !existing.has(message.id)), ...current];
      });
    } catch (caught) {
      if (isCurrentSession(controller) && !(caught instanceof ProjectGoneError)) {
        setDaemonError(caught instanceof Error ? caught : localizedMessage('chat:useAgentRun.unableToLoadOlderMessages'));
      }
    } finally {
      if (isCurrentSession(controller)) {
        olderLoadingRef.current = false;
        setOlderMessagesLoading(false);
      }
    }
  };
  const stream = async (run: RunRecord, afterEventId: number): Promise<void> => {
    const session = historyAbortRef.current;

    if (!isCurrentSession(session) || run.projectId !== projectId || run.conversationId !== conversationId) {
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();

    abortRef.current = controller;
    const generation = ++generationRef.current;
    let terminal = false;

    cursorRef.current = afterEventId;
    setConnectionState('connecting');
    let pendingEvents: RunSSEEvent[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    const flushEvents = (): void => {
      if (flushTimer !== undefined) {
        clearTimeout(flushTimer);
        flushTimer = undefined;
      }
      if (pendingEvents.length === 0) {
        return;
      }
      const batch = pendingEvents;

      pendingEvents = [];
      if (isCurrentSession(session) && !controller.signal.aborted && generationRef.current === generation) {
        setMessages(current => appendEvents(current, batch));
      }
    };
    const scheduleFlush = (): void => {
      if (flushTimer === undefined) {
        flushTimer = setTimeout(flushEvents, 50);
      }
    };

    try {
      await client.streamRunEvents(run.runId, conversationId, afterEventId, {
        onDiagnostic: () => undefined,
        onEvent: event => {
          if (!isCurrentSession(session) || controller.signal.aborted || generationRef.current !== generation || event.runId !== run.runId) {
            return;
          }
          cursorRef.current = Math.max(cursorRef.current, event.eventId);
          pendingEvents.push(event);
          if (event.type === 'end') {
            flushEvents();
          } else {
            scheduleFlush();
          }
          if (event.type === 'agent') {
            setConnectionState('streaming');
            const payload = event.payload;

            if (payload.type === 'canvas_command_proposal') {
              setProposal(payload.proposal);
            }
            if (payload.type === 'tool_result') {
              setProposal(current => current?.proposalId === payload.toolUseId ? undefined : current);
            }
          } else if (event.type === 'end') {
            terminal = true;
            const ended = { ...run, status: event.payload.reason, latestEventId: event.eventId, terminalReason: event.payload.reason };

            updateRun(ended);
            setConnectionState(event.payload.reason);
            void refreshMessages().catch(() => undefined);
          }
        },
      }, controller.signal, projectId);
      flushEvents();
      if (isCurrentSession(session) && !controller.signal.aborted && generationRef.current === generation && !terminal) {
        setConnectionState('interrupted');
      }
    } catch (caught) {
      flushEvents();
      if (!isCurrentSession(session) || controller.signal.aborted || generationRef.current !== generation) {
        return;
      }
      if (caught instanceof ProjectGoneError) {
        return;
      }
      setConnectionState('interrupted');
      setDaemonError(caught instanceof Error ? caught : localizedMessage('chat:useAgentRun.eventStreamConnectionHasBeenInterrupted'));
    }
  };

  useEffect(() => {
    if (!enabled) {
      historyAbortRef.current?.abort();
      abortRef.current?.abort();
      updateRun(undefined);
      setConnectionState('idle');
      setMessagesLoading(false);

      return;
    }
    let disposed = false;
    const historyController = new AbortController();

    historyAbortRef.current?.abort();
    historyAbortRef.current = historyController;
    const messageRequest = ++messageRequestRef.current;

    historyExtendedRef.current = false;
    olderLoadingRef.current = false;
    setNextBeforePosition(undefined);
    setOlderMessagesLoading(false);
    abortRef.current?.abort();
    updateRun(undefined);
    setMessages([]);
    setCreativeSessions([]);
    setProposal(undefined);
    setConnectionState('idle');
    setDaemonError(undefined);
    setMessagesLoading(true);
    void refreshCreativeSessions();
    void client.getMessages(projectId, conversationId, undefined, historyController.signal).then(async response => {
      if (disposed || messageRequest !== messageRequestRef.current) {
        return;
      }
      setMessages(response.messages);
      setNextBeforePosition(response.nextBeforePosition);
      setProposal(pendingProposal(response.messages));
      const activeMessage = [...response.messages].reverse().find(message => message.runId && message.runStatus && !terminalStatuses.has(message.runStatus));

      if (activeMessage?.runId) {
        const restored = await client.getRun(activeMessage.runId, conversationId, historyController.signal, projectId);

        if (disposed || messageRequest !== messageRequestRef.current) {
          return;
        }
        updateRun(restored.run);
        void stream(restored.run, activeMessage.lastRunEventId ?? 0);
      }
    }).catch((caught: unknown) => {
      if (!disposed && messageRequest === messageRequestRef.current && !(caught instanceof ProjectGoneError)) {
        setDaemonError(caught instanceof Error ? caught : localizedMessage('chat:useAgentRun.unableToResumeConversation'));
      }
    }).finally(() => {
      if (!disposed && messageRequest === messageRequestRef.current) {
        setMessagesLoading(false);
      }
    });

    return () => {
      disposed = true; historyController.abort(); abortRef.current?.abort();
    };
  }, [projectId, conversationId, enabled]);

  useEffect(() => {
    const refresh = (): void => {
      const controller = historyAbortRef.current;

      if (!controller || controller.signal.aborted || identityRef.current.projectId !== projectId || identityRef.current.conversationId !== conversationId) {
        return;
      }
      void client.getCreativeSessions(projectId, conversationId, controller.signal).then(result => {
        if (historyAbortRef.current === controller && !controller.signal.aborted) {
          setCreativeSessions(result.sessions);
        }
      }).catch(() => undefined);
    };

    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);

    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [projectId, conversationId]);

  return {
    activeRun, connectionState, daemonError, messages, messagesLoading, proposal, projectId, conversationId,
    hasOlderMessages: nextBeforePosition !== undefined, olderMessagesLoading, loadOlderMessages,
    cancel: async () => {
      const run = activeRunRef.current;
      const controller = historyAbortRef.current;

      if (!isCurrentSession(controller)) {
        return;
      }
      const action = ++runActionRef.current;

      const active = run && !terminalStatuses.has(run.status);

      abortRef.current?.abort();
      if (active) { updateRun({ ...run, status: 'canceled', terminalReason: 'canceled' }); }
      setConnectionState('canceled');
      setProposal(undefined);
      setMessages(current => finalizeActiveAssistantMessagesOnStop(current, new Date().toISOString()));
      setDaemonError(undefined);
      if (!active) { return; }
      try {
        const response = await client.cancelRun(run.runId, conversationId, projectId);

        if (!isCurrentSession(controller) || action !== runActionRef.current) {
          return;
        }
        updateRun(response.run);
        if (terminalStatuses.has(response.run.status)) {
          setConnectionState(response.run.status as RunConnectionState);
        }
        void refreshMessages(true).catch((caught: unknown) => {
          if (isCurrentSession(controller) && action === runActionRef.current && !(caught instanceof ProjectGoneError)) {
            setDaemonError(caught instanceof Error ? caught : localizedMessage('chat:useAgentRun.unableToRefreshCanceledConversation'));
          }
        });
      } catch (caught) {
        if (!isCurrentSession(controller) || action !== runActionRef.current) {
          return;
        }
        if (caught instanceof ProjectGoneError) {
          return;
        }
        setDaemonError(caught instanceof Error ? caught : localizedMessage('chat:useAgentRun.unableToStopCurrentRun'));
        void refreshMessages().catch(() => undefined);
      }
    },
    recoverRequest: async clientRequestId => {
      const controller = historyAbortRef.current;

      if (!isCurrentSession(controller)) { throw new LocalizedError('chat:useAgentRun.unableToResumeConversation'); }
      const { run } = await client.getRunReceipt(projectId, conversationId, clientRequestId, controller.signal);

      if (!isCurrentSession(controller)) { throw new LocalizedError('chat:useAgentRun.unableToResumeConversation'); }
      if (run === null) { return false; }
      if (!run || run.projectId !== projectId || run.conversationId !== conversationId) { throw new LocalizedError('chat:useAgentRun.unableToResumeConversation'); }
      lastAnnotated.current = undefined;
      await refreshMessages(true);
      if (isCurrentSession(controller) && !terminalStatuses.has(run.status) && activeRunRef.current?.runId !== run.runId) {
        updateRun(run);
        void stream(run, 0);
      }

      return true;
    },
    reconnect: async () => {
      const run = activeRunRef.current;

 if (run) {
        await stream(run, cursorRef.current);
      }
    },
    refreshMessages,
    creativeSessions,
    submitInteractionResponse: async (interactionId, response, capture) => {
      const controller = historyAbortRef.current;

      if (!isCurrentSession(controller)) {
        return;
      }
      let result: Awaited<ReturnType<AppClient['submitInteractionResponse']>>;

      try {
        result = await client.submitInteractionResponse(projectId, conversationId, interactionId, response, interactionCanvasCapture(capture));
      } catch (error) {
        if (isCurrentSession(controller)) {
          await refreshCreativeSessions();
        }
        throw error;
      }

      if (isCurrentSession(controller)) {
        await refreshCreativeSessions();
        await refreshMessages();
        if (result.continuationRun) {
          updateRun(result.continuationRun);
          void stream(result.continuationRun, 0);
        }
      }
    },
    send: async (message, runtimeId, capture, modelConfigRef, runtimeModel, attachments, canvasElementIds, agentId = 'agent', task = { kind: 'agent' }, batch) => {
      const trimmed = message.trim();
      const controller = historyAbortRef.current;

      if (!isCurrentSession(controller) || !trimmed && !attachments?.length && !canvasElementIds?.length && !batch) {
        return false;
      }
      const pendingInteractions = creativeSessions.flatMap(session => session.interactions)
        .filter(interaction => interaction.state === 'pending');

      if (trimmed && !attachments?.length && !canvasElementIds?.length && !batch && agentId === 'agent' && task.kind === 'agent' && !task.regenerateExport && pendingInteractions.length === 1) {
        const interaction = pendingInteractions[0];
        const requestKey = canonicalSerialize({ interactionId: interaction.request.interactionId, message: trimmed });
        const clientRequestId = interactionResponseIdsRef.current.get(requestKey) ?? requestId();

        interactionResponseIdsRef.current.set(requestKey, clientRequestId);
        setConnectionState('connecting');
        try {
          const result = await client.submitInteractionResponse(projectId, conversationId, interaction.request.interactionId,
            interactionResponseForText(interaction, trimmed, clientRequestId), interactionCanvasCapture(capture));

            if (isCurrentSession(controller)) {
            await refreshCreativeSessions();
            await refreshMessages();
            if (result.continuationRun) {
              updateRun(result.continuationRun);
              void stream(result.continuationRun, 0);
            } else {
              setConnectionState('suspended');
            }
          }

          return true;
        } catch (caught) {
          if (isCurrentSession(controller) && !(caught instanceof ProjectGoneError)) {
            await refreshCreativeSessions();
            setConnectionState('suspended');
            setDaemonError(caught instanceof Error ? caught : localizedMessage('chat:useAgentRun.unableToSubmitCreationRequirementReply'));
          }

          return false;
        }
      }
      const clientRequestId = batch?.requestId ?? requestId();

      if (batch) {
        const signature = JSON.stringify([batch.requestId, runtimeId, modelConfigRef, runtimeModel, attachments, canvasElementIds, getLocale(), capture.canvasVersion, capture.contentHash]);
        const previous = lastAnnotated.current;

        if (previous?.signature === signature) {
          capture = previous.capture;
        } else {
          lastAnnotated.current = { signature, capture };
        }
      }
      const action = ++runActionRef.current;
      let accepted = false;

      setDaemonError(undefined);
      setConnectionState('connecting');
      setMessages(current => [...current, {
        id: `optimistic-${clientRequestId}`, conversationId, role: 'user', content: trimmed, events: [], clientRequestId,
        ...(attachments?.length ? { attachments } : {}),
        ...(canvasElementIds?.length ? { canvasElementIds } : {}),
        ...(batch ? { annotations: batch.annotations } : {}),
        position: (current.at(-1)?.position ?? -1) + 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      }]);
      try {
        const response = await client.createRun({
          protocolVersion: PROTOCOL_VERSION, projectId, conversationId, clientRequestId, message: trimmed, runtimeId,
          agentId, task, locale: getLocale(),
          canvasRevision: capture.canvasRevision, canvasVersion: capture.canvasVersion, canvasContentHash: capture.contentHash,
          canvasSnapshot: capture.snapshot,
          ...(modelConfigRef ? { modelConfigRef } : {}),
          ...(runtimeModel && (runtimeModel.model || runtimeModel.reasoning) ? { runtimeModel } : {}),
          ...(attachments?.length ? { attachments } : {}),
          ...(canvasElementIds?.length ? { canvasElementIds } : {}),
          ...(batch ? { annotations: batch.annotations, annotationPreview: batch.preview } : {}),
        });

        if (!isCurrentSession(controller) || action !== runActionRef.current) {
          if (isCurrentSession(controller) && !terminalStatuses.has(response.run.status)) {
            // Stop may precede the create response. Cancel the accepted Run once its ID is known.
            await client.cancelRun(response.run.runId, conversationId, projectId);
            void refreshMessages(true).catch(() => undefined);
          }

          return false;
        }
        accepted = true;
        if (batch) { lastAnnotated.current = undefined; }
        updateRun(response.run);
        await refreshMessages();
        if (!isCurrentSession(controller) || action !== runActionRef.current) {
          return isCurrentSession(controller);
        }
        void stream(response.run, 0);

        return isCurrentSession(controller);
      } catch (caught) {
        if (!isCurrentSession(controller) || action !== runActionRef.current) {
          return accepted && isCurrentSession(controller);
        }
        if (caught instanceof ProjectGoneError) {
          return false;
        }
        setDaemonError(caught instanceof Error ? caught : localizedMessage('chat:useAgentRun.thisConversationCannotBeStarted'));
        setConnectionState('failed');
        await refreshMessages().catch(() => undefined);

        return accepted;
      }
    },
    sendCanvasContext: async update => {
      const run = activeRunRef.current;
      const controller = historyAbortRef.current;

      if (!isCurrentSession(controller) || !run || terminalStatuses.has(run.status)) {
        return;
      }
      try {
        await client.sendCanvasContext(run.runId, update);
      } catch (caught) {
        if (isCurrentSession(controller) && activeRunRef.current?.runId === run.runId && !(caught instanceof ProjectGoneError) && !(caught instanceof AppRequestError && caught.code === 'RUN_TERMINAL')) {
          setDaemonError(caught instanceof Error ? caught : localizedMessage('chat:useAgentRun.unableToSynchronizeCanvasContext'));
        }
      }
    },
    sendCommandResult: async (result, capture, proposalRunId) => {
      const run = activeRunRef.current;

      if (!isCurrentSession(historyAbortRef.current) || !run || (proposalRunId && run.runId !== proposalRunId)) {
        throw new Error('The Canvas proposal no longer belongs to the active Run.');
      }
      await client.sendCommandResult(run.runId, conversationId, result, capture ? {
        protocolVersion: PROTOCOL_VERSION,
        mutationId: capture.mutationId,
        expectedVersion: capture.expectedVersion,
        expectedHash: capture.expectedHash,
        items: capture.items,
      } : undefined);
    },
    sendCanvasRenderResult: async (runId, result) => {
      const run = activeRunRef.current;

      if (!isCurrentSession(historyAbortRef.current) || run?.runId !== runId || terminalStatuses.has(run.status)) {
        return;
      }
      await client.sendCanvasRenderResult(runId, conversationId, result);
    },
    sendCanvasExportResult: async (runId, result) => {
      const run = activeRunRef.current;

      if (!isCurrentSession(historyAbortRef.current) || run?.runId !== runId || terminalStatuses.has(run.status)) {
        return;
      }
      await client.sendCanvasExportResult(runId, conversationId, result);
    },
  };
}
