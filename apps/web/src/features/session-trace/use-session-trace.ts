import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatMessageRecord,
  ConversationSummary,
  ProjectRecord,
  RunSSEEvent,
} from '@galacean/artis-app-protocol';
import { useDisplayMessage, localizedMessage } from '../../shared/i18n/react';
import { AppClient } from '../../shared/api/app-client';
import { readBrowserPreferences } from '../../shared/preferences-store';

const TERMINAL_RUN_STATUSES = new Set(['suspended', 'completed', 'failed', 'canceled']);
const POLL_INTERVAL_MS = 2500;

export type SessionTraceStatus = 'loading' | 'ready' | 'error'

function appendRunEvent (messages: ChatMessageRecord[], event: RunSSEEvent): ChatMessageRecord[] {
  return messages.map(message => {
    if (message.runId !== event.runId || message.events.some(current => current.eventId === event.eventId)) {
      return message;
    }
    const events = [...message.events, event].sort((left, right) => left.eventId - right.eventId);
    const content = events.flatMap(current => current.type === 'agent' && current.payload.type === 'text_delta' ? [current.payload.delta] : []).join('');

    return {
      ...message,
      events,
      content,
      lastRunEventId: Math.max(message.lastRunEventId ?? 0, event.eventId),
      updatedAt: event.occurredAt,
    };
  });
}

function activeMessageOf (messages: ChatMessageRecord[]): ChatMessageRecord | undefined {
  return [...messages].reverse().find(message => message.runId !== undefined && message.runStatus !== undefined && !TERMINAL_RUN_STATUSES.has(message.runStatus));
}

export type SessionTraceState = {
  projects: ProjectRecord[];
  conversations: ConversationSummary[];
  messages: ChatMessageRecord[];
  selectedProjectId: string;
  selectedConversationId: string;
  status: SessionTraceStatus;
  error?: string;
  live: boolean;
  streaming: boolean;
  lastUpdated: number;
  setLive: (value: boolean) => void;
  setSelectedProjectId: (projectId: string) => void;
  setSelectedConversationId: (conversationId: string) => void;
  refresh: () => Promise<void>;
}

export function useSessionTrace (): SessionTraceState {
  const clientRef = useRef(new AppClient());
  const client = clientRef.current;
  const pollRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const sseAbortRef = useRef<AbortController | undefined>(undefined);
  const sseRunRef = useRef<string | undefined>(undefined);
  const refreshAbortRef = useRef<AbortController | undefined>(undefined);
  const refreshRequestRef = useRef(0);
  const refreshPendingRef = useRef(false);
  const pollRefreshRef = useRef<(projectId: string, conversationId: string) => Promise<void>>(() => Promise.resolve());

  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [selectedConversationId, setSelectedConversationId] = useState('');
  const [status, setStatus] = useState<SessionTraceStatus>('loading');
  const [error, setError] = useDisplayMessage();
  const [live, setLive] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(0);
  const selectionRef = useRef({ projectId: selectedProjectId, conversationId: selectedConversationId, live });

  selectionRef.current = { projectId: selectedProjectId, conversationId: selectedConversationId, live };

  const stopStream = useCallback((): void => {
    sseAbortRef.current?.abort();
    sseAbortRef.current = undefined;
    sseRunRef.current = undefined;
    setStreaming(false);
  }, []);

  const openStream = useCallback((conversationId: string, message: ChatMessageRecord): void => {
    if (!message.runId) {
      return;
    }
    stopStream();
    const controller = new AbortController();
    const session = refreshAbortRef.current;

    sseAbortRef.current = controller;
    sseRunRef.current = message.runId;
    setStreaming(true);
    const afterEventId = message.lastRunEventId ?? 0;

    void client.streamRunEvents(message.runId, conversationId, afterEventId, {
      onDiagnostic: () => undefined,
      onEvent: event => {
        if (!session || session.signal.aborted || refreshAbortRef.current !== session || controller.signal.aborted || sseAbortRef.current !== controller || selectionRef.current.conversationId !== conversationId) {
          return;
        }
        setMessages(current => {
          const next = appendRunEvent(current, event);

          return next === current ? current : next;
        });
        setLastUpdated(Date.now());
      },
    }, controller.signal, selectedProjectId).catch(() => {
      // Stream errors are expected when runs terminate; the poll reconciles.
    }).finally(() => {
      if (sseAbortRef.current === controller) {
        sseAbortRef.current = undefined;
        sseRunRef.current = undefined;
        setStreaming(false);
      }
    });
  }, [client, selectedProjectId, stopStream]);

  const reconcileStream = useCallback((conversationId: string, current: ChatMessageRecord[]): void => {
    const active = activeMessageOf(current);

    if (!active?.runId) {
      stopStream();

      return;
    }
    if (sseRunRef.current === active.runId) {
      return;
    }
    openStream(conversationId, active);
  }, [openStream, stopStream]);

  const fullRefresh = useCallback(async (projectId: string, conversationId: string): Promise<void> => {
    const controller = refreshAbortRef.current;

    if (!controller || controller.signal.aborted || selectionRef.current.projectId !== projectId || selectionRef.current.conversationId !== conversationId) {
      return;
    }
    const request = ++refreshRequestRef.current;
    const isCurrent = (): boolean => !controller.signal.aborted && refreshAbortRef.current === controller &&
      selectionRef.current.projectId === projectId && selectionRef.current.conversationId === conversationId && refreshRequestRef.current === request;

    refreshPendingRef.current = true;
    try {
      const response = await client.getMessages(projectId, conversationId, undefined, controller.signal);

      if (!isCurrent()) {
        return;
      }
      const history = [...response.messages];
      let before = response.nextBeforePosition;

      while (before !== undefined) {
        const older = await client.getMessages(projectId, conversationId, before, controller.signal);

        if (!isCurrent()) {
          return;
        }

        history.unshift(...older.messages);
        before = older.nextBeforePosition;
      }
      setMessages(current => history.map(message => {
        const existing = current.find(candidate => candidate.id === message.id);

        return existing && (existing.lastRunEventId ?? 0) > (message.lastRunEventId ?? 0)
          ? { ...message, content: existing.content, events: existing.events, lastRunEventId: existing.lastRunEventId, updatedAt: existing.updatedAt }
          : message;
      }));
      setLastUpdated(Date.now());
      setError(undefined);
      setStatus('ready');
      if (selectionRef.current.live) {
        if (activeMessageOf(history)) {
          reconcileStream(conversationId, history);
          if (!pollRef.current) {
            pollRef.current = setInterval(() => {
              if (!refreshPendingRef.current) {
                void pollRefreshRef.current(projectId, conversationId);
              }
            }, POLL_INTERVAL_MS);
          }
        } else if (pollRef.current) {
          clearInterval(pollRef.current);
          pollRef.current = undefined;
        }
      }
    } catch (caught) {
      if (isCurrent()) {
        setError(caught instanceof Error ? caught : localizedMessage('trace:useSessionTrace.unableToLoadMessagesForThisSession'));
        setStatus('error');
      }
    } finally {
      if (isCurrent()) {
        refreshPendingRef.current = false;
      }
    }
  }, [client, reconcileStream]);

  pollRefreshRef.current = fullRefresh;

  // Load projects once.
  useEffect(() => {
    let disposed = false;

    setStatus('loading');
    void client.getProjects().then(response => {
      if (disposed || response.projects.length === 0) {
        return;
      }
      const preferred = response.projects[0];

      setProjects(response.projects);
      setSelectedProjectId(preferred.id);
    }).catch((caught: unknown) => {
      if (!disposed) {
        setError(caught instanceof Error ? caught : localizedMessage('trace:useSessionTrace.unableToLoadProjectList'));
        setStatus('error');
      }
    });

    return () => {
      disposed = true;
    };
  }, [client]);

  // Load conversations when the project changes.
  useEffect(() => {
    if (!selectedProjectId) {
      return;
    }
    let disposed = false;

    setConversations([]);
    setSelectedConversationId('');
    void client.getConversations(selectedProjectId).then(response => {
      if (disposed || response.conversations.length === 0) {
        return;
      }
      const preferences = readBrowserPreferences();
      const preferred = preferences.activeConversationByProject?.[selectedProjectId];
      const target = response.conversations.find(conversation => conversation.id === preferred) ?? response.conversations[0];

      setConversations(response.conversations);
      setSelectedConversationId(target.id);
    }).catch((caught: unknown) => {
      if (!disposed) {
        setError(caught instanceof Error ? caught : localizedMessage('trace:useSessionTrace.unableToLoadSessionList'));
      }
    });

    return () => {
      disposed = true;
    };
  }, [client, selectedProjectId]);

  // Load messages + wire live monitoring whenever the conversation or live flag changes.
  useEffect(() => {
    if (!selectedConversationId || !conversations.some(conversation => conversation.id === selectedConversationId && conversation.projectId === selectedProjectId)) {
      setMessages([]);
      stopStream();

      return;
    }
    const controller = new AbortController();

    refreshAbortRef.current?.abort();
    refreshAbortRef.current = controller;
    refreshPendingRef.current = false;

    setStatus('loading');
    setMessages([]);
    stopStream();
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = undefined;
    }
    void fullRefresh(selectedProjectId, selectedConversationId);
    if (live) {
      pollRef.current = setInterval(() => {
        if (!refreshPendingRef.current) {
          void fullRefresh(selectedProjectId, selectedConversationId);
        }
      }, POLL_INTERVAL_MS);
    }

    return () => {
      controller.abort();
      stopStream();
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = undefined;
      }
    };
  }, [client, conversations, selectedProjectId, selectedConversationId, live, fullRefresh, stopStream]);

  useEffect(() => {
    const refreshWhenVisible = (): void => {
      if (selectionRef.current.live && document.visibilityState === 'visible') {
        void fullRefresh(selectedProjectId, selectedConversationId);
      }
    };

    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [fullRefresh, selectedProjectId, selectedConversationId]);

  const refresh = useCallback(async (): Promise<void> => {
    await fullRefresh(selectedProjectId, selectedConversationId);
  }, [fullRefresh, selectedProjectId, selectedConversationId]);

  return {
    projects, conversations, messages, selectedProjectId, selectedConversationId,
    status, error, live, streaming, lastUpdated,
    setLive, setSelectedProjectId, setSelectedConversationId, refresh,
  };
}
