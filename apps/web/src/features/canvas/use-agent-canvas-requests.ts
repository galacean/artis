import { useEffect, useRef } from 'react';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasContextUpdate, CanvasDelta, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasExportResult, CanvasRenderResult } from '@galacean/artis-app-protocol';
import { checkRenderers } from '../code-workspace/renderer-check';
import { AppClient, AppRequestError } from '../../shared/api/app-client';
import type { AgentRunState } from '../chat';
import { CanvasExportError, executeAgentCanvasExport } from './agent-canvas-export';
import type { ArtisCanvasBridgeState } from './use-artis-canvas-bridge';

const terminalStatuses = new Set(['suspended', 'completed', 'failed', 'canceled']);
const CANVAS_RENDER_TIMEOUT_MS = 30_000;
const CANVAS_CONTEXT_DEBOUNCE_MS = 300;
const client = new AppClient();

type CanvasContextMailbox = {
  runId: string;
  sequence: number;
  inFlight: boolean;
  pending?: { snapshot: CanvasSnapshot; delta?: CanvasDelta; completions: { resolve: () => void; reject: (error: unknown) => void }[] };
  timer?: ReturnType<typeof setTimeout>;
  lastSentKey?: string;
  lastSentSnapshot?: CanvasSnapshot;
}

function snapshotKey (snapshot: CanvasSnapshot): string {
  return JSON.stringify([
    snapshot.canvasRevision, snapshot.snapshotId, snapshot.document, snapshot.selection,
    snapshot.viewport, snapshot.canvas, snapshot.capabilities, snapshot.history,
  ]);
}

function equalSerialized (left: unknown, right: unknown): boolean {
  return left === right || JSON.stringify(left) === JSON.stringify(right);
}

function snapshotMatchesExcept (previous: CanvasSnapshot, next: CanvasSnapshot, excluded: 'selection' | 'viewport'): boolean {
  if (previous.canvasRevision !== next.canvasRevision) {
    return false;
  }

  return equalSerialized(previous.document, next.document)
    && (excluded === 'selection' || equalSerialized(previous.selection, next.selection))
    && (excluded === 'viewport' || equalSerialized(previous.viewport, next.viewport))
    && equalSerialized(previous.canvas, next.canvas)
    && equalSerialized(previous.capabilities, next.capabilities)
    && equalSerialized(previous.history, next.history);
}

function ensureMailbox (
  mailboxRef: { current: CanvasContextMailbox | undefined },
  runId: string,
): CanvasContextMailbox {
  let mailbox = mailboxRef.current;

  if (mailbox?.runId !== runId) {
    if (mailbox?.timer) {
      clearTimeout(mailbox.timer);
    }
    mailbox = { runId, sequence: 0, inFlight: false };
    mailboxRef.current = mailbox;
  }

  return mailbox;
}

function createCanvasContextUpdate (
  mailbox: CanvasContextMailbox,
  conversationId: string,
  runId: string,
  snapshot: CanvasSnapshot,
  delta?: CanvasDelta,
): CanvasContextUpdate {
  const base = {
    protocolVersion: PROTOCOL_VERSION,
    runId,
    conversationId,
    canvasRevision: snapshot.canvasRevision,
    sequence: ++mailbox.sequence,
  } as const;
  const previous = mailbox.lastSentSnapshot;

  if (previous && delta && 'canvasRevision' in delta && 'snapshotId' in delta &&
      delta.canvasRevision === snapshot.canvasRevision && delta.snapshotId === snapshot.snapshotId) {
    if (delta.kind === 'selection.changed' && JSON.stringify(delta.selection) === JSON.stringify(snapshot.selection) && snapshotMatchesExcept(previous, snapshot, 'selection')) {
      return { ...base, kind: 'delta', delta };
    }
    if (delta.kind === 'viewport.changed' && JSON.stringify(delta.viewport) === JSON.stringify(snapshot.viewport) && snapshotMatchesExcept(previous, snapshot, 'viewport')) {
      return { ...base, kind: 'delta', delta };
    }
  }

  return { ...base, kind: 'snapshot', snapshot };
}

function enqueueCanvasContextUpdate (
  mailbox: CanvasContextMailbox,
  conversationId: string,
  runId: string,
  snapshot: CanvasSnapshot,
  send: (update: CanvasContextUpdate) => Promise<unknown>,
  isCurrent: () => boolean,
  delta?: CanvasDelta,
): Promise<void> {
  const previousCompletions = mailbox.pending?.completions ?? [];
  const completion = new Promise<void>((resolve, reject) => {
    mailbox.pending = { snapshot, ...(delta ? { delta } : {}), completions: [...previousCompletions, { resolve, reject }] };
  });

  const drain = async (): Promise<void> => {
    if (mailbox.inFlight) {
      return;
    }
    mailbox.inFlight = true;
    try {
      while (mailbox.pending) {
        const pending = mailbox.pending;

        mailbox.pending = undefined;
        if (!isCurrent()) {
          const error = new Error('Canvas context mailbox is no longer active.');

          pending.completions.forEach(({ reject }) => reject(error));
          continue;
        }
        const update = createCanvasContextUpdate(mailbox, conversationId, runId, pending.snapshot, pending.delta);

        try {
          await send(update);
          mailbox.lastSentKey = snapshotKey(pending.snapshot);
          mailbox.lastSentSnapshot = pending.snapshot;
          pending.completions.forEach(({ resolve }) => resolve());
        } catch (error) {
          mailbox.lastSentKey = undefined;
          mailbox.lastSentSnapshot = undefined;
          pending.completions.forEach(({ reject }) => reject(error));
        }
      }
    } finally {
      mailbox.inFlight = false;
    }
  };

  void drain();

  return completion;
}

function withTimeout<T> (promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CAPTURE_TIMEOUT')), timeoutMs);

    void promise.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    ).catch(error => {
      reject(error instanceof Error ? error : new Error(String(error)));
    });
  });
}

async function publishCanvasSnapshot (
  mailboxRef: { current: CanvasContextMailbox | undefined },
  agentRef: { current: AgentRunState },
  conversationId: string,
  runId: string,
  snapshot: CanvasSnapshot,
): Promise<void> {
  const mailbox = ensureMailbox(mailboxRef, runId);

  if (mailbox.timer) {
    clearTimeout(mailbox.timer);
    mailbox.timer = undefined;
  }
  await enqueueCanvasContextUpdate(
    mailbox, conversationId, runId, snapshot,
    update => agentRef.current.sendCanvasContext(update),
    () => mailboxRef.current === mailbox,
  );
}

export function useAgentCanvasRequests (agent: AgentRunState, canvas: ArtisCanvasBridgeState): void {
  const { projectId, conversationId, activeRun, messages } = agent;
  const { bridge } = canvas;
  const agentRef = useRef(agent);
  const canvasRef = useRef(canvas);
  const publishCanvasDeltaRef = useRef<(delta: CanvasDelta) => void>(() => undefined);
  const contextMailboxRef = useRef<CanvasContextMailbox | undefined>(undefined);
  const checkedPackages = useRef(new Map<string, AbortController>());
  const handledRenderRequestsRef = useRef(new Set<string>());
  const renderedAssetsRef = useRef(new Map<string, Promise<string>>());
  const handledExportRequestsRef = useRef(new Set<string>());
  const activeRunForExportRef = useRef(agent.activeRun);

  agentRef.current = agent;
  canvasRef.current = canvas;
  activeRunForExportRef.current = agent.activeRun;

  publishCanvasDeltaRef.current = (delta: CanvasDelta): void => {
    const run = agent.activeRun;

    if (!run || terminalStatuses.has(run.status) || !canvas.bridge || delta.kind === 'canvas.availability') {
      return;
    }
    // Agent command results are already included in command acknowledgments and need no separate response.
    if (delta.kind === 'document.changed' && delta.origin === 'agent') {
      return;
    }
    const currentMailbox = ensureMailbox(contextMailboxRef, run.runId);

    if (currentMailbox.timer) {
      clearTimeout(currentMailbox.timer);
    }
    currentMailbox.timer = setTimeout(() => {
      currentMailbox.timer = undefined;
      const publishSnapshot = async (): Promise<void> => {
        const snapshot = await canvas.bridge!.getSnapshot();

        if (contextMailboxRef.current !== currentMailbox || terminalStatuses.has(agent.activeRun?.status ?? 'completed')) {
          return;
        }
        const key = snapshotKey(snapshot);

        if (key === currentMailbox.lastSentKey) {
          return;
        }
        currentMailbox.lastSentKey = key;
        void enqueueCanvasContextUpdate(
          currentMailbox, conversationId, run.runId, snapshot,
          update => agent.sendCanvasContext(update),
          () => contextMailboxRef.current === currentMailbox && agentRef.current.activeRun?.runId === run.runId,
          delta,
        );
      };

      void publishSnapshot().catch(() => undefined);
    }, CANVAS_CONTEXT_DEBOUNCE_MS);
  };

  useEffect(() => {
    if (!bridge || !activeRun || terminalStatuses.has(activeRun.status)) {
      return;
    }

    return bridge.subscribe(delta => {
      publishCanvasDeltaRef.current(delta);
    });
  }, [activeRun, bridge]);

  useEffect(() => () => {
    if (contextMailboxRef.current?.timer) {
      clearTimeout(contextMailboxRef.current.timer);
    }
    contextMailboxRef.current = undefined;
  }, [agent.activeRun?.runId]);

  useEffect(() => {
    const checks = checkedPackages.current;

    return () => {
      for (const controller of checks.values()) { controller.abort(); }
      checks.clear();
    };
  }, [activeRun?.runId]);

  useEffect(() => {
    if (!activeRun || terminalStatuses.has(activeRun.status)) { return; }
    for (const message of messages) {
      if (message.runId !== activeRun.runId) { continue; }
      for (const event of message.events) {
        if (event.type !== 'agent' || event.payload.type !== 'plugin_check_request') { continue; }
        const { requestId } = event.payload;

        if (checkedPackages.current.has(requestId)) { continue; }
        const controller = new AbortController();

        checkedPackages.current.set(requestId, controller);
        const check = client.rendererCheck(projectId, activeRun.runId, requestId);

        void check.read(controller.signal).then(async ({ renderers, config, locales }) => {
          let error: string | undefined;

          try { await checkRenderers(renderers, controller.signal, config, locales); } catch (cause) {
            error = cause instanceof Error ? cause.message : 'Renderer test failed.';
          }
          if (!controller.signal.aborted) { await check.finish(error); }
        }).catch(() => { /* The request may have expired or another connected canvas already answered. */ });
      }
    }
  }, [projectId, activeRun, messages]);

  useEffect(() => {
    handledRenderRequestsRef.current.clear();
    handledExportRequestsRef.current.clear();
  }, [agent.activeRun?.runId]);

  useEffect(() => {
    const run = activeRun;
    const currentCanvas = canvasRef.current;

    if (!run || terminalStatuses.has(run.status) && run.status !== 'completed' || !bridge) {
      return;
    }
    const events = messages.flatMap(message => message.runId === run.runId ? message.events : []);
    const completed = new Set(events.flatMap(event => event.type === 'agent' && event.payload.type === 'tool_result' ? [event.payload.toolUseId] : []));

    for (const event of events) {
      if (event.type !== 'agent' || event.payload.type !== 'canvas_render_request') {
        continue;
      }
      const request = event.payload.request;

      if (completed.has(request.requestId) || handledRenderRequestsRef.current.has(request.requestId)) {
        continue;
      }
      handledRenderRequestsRef.current.add(request.requestId);
      void (async () => {
        const result: CanvasRenderResult = {
          requestId: request.requestId, canvasRevision: request.canvasRevision, snapshotId: request.snapshotId,
        };

        try {
          const before = await bridge.getSnapshot();

          if (before.canvasRevision !== request.canvasRevision || before.snapshotId !== request.snapshotId) {
            result.errorCode = 'CANVAS_STALE';
            await publishCanvasSnapshot(contextMailboxRef, agentRef, conversationId, run.runId, before);
          } else {
              const renderKey = JSON.stringify([projectId, run.runId, request.canvasRevision, request.snapshotId, request.itemIds ?? null, request.time ?? null]);
            let assetPath = renderedAssetsRef.current.get(renderKey);

            if (!assetPath) {
              assetPath = (async () => {
                const dataURL = await withTimeout(
                  currentCanvas.renderCanvas(request.itemIds, request.time),
                  CANVAS_RENDER_TIMEOUT_MS,
                );

                if (!dataURL) {
                  throw new Error('CANVAS_EMPTY');
                }
                if (!dataURL.startsWith('data:image/png;base64,') || dataURL.length > 11_000_000) {
                  throw new Error('RENDER_TOO_LARGE');
                }
                const after = await bridge.getSnapshot();

                if (after.canvasRevision !== request.canvasRevision || after.snapshotId !== request.snapshotId) {
                  await publishCanvasSnapshot(contextMailboxRef, agentRef, conversationId, run.runId, after);
                  throw new Error('CANVAS_STALE');
                }
                const blob = await (await fetch(dataURL)).blob();

                if (blob.size > 8_000_000) {
                  throw new Error('RENDER_TOO_LARGE');
                }
                const uploaded = await client.uploadCanvasRender(projectId, run.runId, new File([blob], 'canvas-render.png', { type: 'image/png' }));

                return uploaded.asset.path;
              })();
              renderedAssetsRef.current.set(renderKey, assetPath);
              if (renderedAssetsRef.current.size > 32) {
                const oldestKey = renderedAssetsRef.current.keys().next().value;

                if (oldestKey !== undefined) {
                  renderedAssetsRef.current.delete(oldestKey);
                }
              }
            }
            try {
              result.assetPath = await assetPath;
            } catch (error) {
              renderedAssetsRef.current.delete(renderKey);
              result.errorCode = error instanceof Error && ['CANVAS_EMPTY', 'CANVAS_STALE', 'RENDER_TOO_LARGE', 'CAPTURE_TIMEOUT'].includes(error.message)
                ? error.message
                : 'CAPTURE_FAILED';
            }
          }
        } catch {
          result.errorCode = 'CAPTURE_FAILED';
        }
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            await agentRef.current.sendCanvasRenderResult(run.runId, result);

            return;
          } catch (error) {
            if (error instanceof AppRequestError && error.status >= 400 && error.status < 500 && error.status !== 429) {
              return;
            }
            if (attempt < 2) {
              await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
            }
          }
        }
        handledRenderRequestsRef.current.delete(request.requestId);
      })();
    }
  }, [messages, activeRun, bridge, conversationId, projectId]);

  useEffect(() => {
    const run = activeRun;
    const service = canvasRef.current.getCanvasExportService();

    if (!run || terminalStatuses.has(run.status) || !bridge || !service) {
      return;
    }
    const events = messages.flatMap(message => message.runId === run.runId ? message.events : []);
    const completed = new Set(events.flatMap(event => event.type === 'agent' && event.payload.type === 'tool_result' ? [event.payload.toolUseId] : []));

    for (const event of events) {
      if (event.type !== 'agent' || event.payload.type !== 'canvas_export_request') {
        continue;
      }
      const request = event.payload.request;

      if (completed.has(request.requestId) || handledExportRequestsRef.current.has(request.requestId)) {
        continue;
      }
      handledExportRequestsRef.current.add(request.requestId);
      void (async () => {
        const result: CanvasExportResult = {
          requestId: request.requestId, canvasRevision: request.canvasRevision, snapshotId: request.snapshotId,
        };

        try {
          const before = await bridge.getSnapshot();

          if (before.canvasRevision !== request.canvasRevision || before.snapshotId !== request.snapshotId) {
            result.errorCode = 'CANVAS_STALE';
          } else {
            const isCancelled = (): boolean => activeRunForExportRef.current?.runId !== run.runId
              || terminalStatuses.has(activeRunForExportRef.current.status);
            const exported = await executeAgentCanvasExport(service, request, isCancelled);

            if (isCancelled()) {
              handledExportRequestsRef.current.delete(request.requestId);

              return;
            }
            const after = await bridge.getSnapshot();

            if (after.canvasRevision !== request.canvasRevision || after.snapshotId !== request.snapshotId) {
              result.errorCode = 'CANVAS_STALE';
            } else if (exported.blob.size < 1 || exported.blob.size > 300 * 1024 * 1024) {
              result.errorCode = 'EXPORT_SIZE_INVALID';
            } else {
              const file = new File([exported.blob], exported.fileName, { type: exported.mime });
              const uploaded = await client.uploadProjectExport(projectId, file);

              result.asset = uploaded.asset;
            }
          }
        } catch (error) {
          result.errorCode = error instanceof CanvasExportError ? error.code : 'EXPORT_FAILED';
        }
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            await agentRef.current.sendCanvasExportResult(run.runId, result);

            return;
          } catch {
            if (attempt < 2) {
              await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
            }
          }
        }
        handledExportRequestsRef.current.delete(request.requestId);
      })();
    }
  }, [messages, activeRun, bridge, projectId]);
}
