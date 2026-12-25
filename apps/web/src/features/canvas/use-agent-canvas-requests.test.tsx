// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasDelta, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import { AppClient, AppRequestError } from '../../shared/api/app-client';
import type { AgentRunState } from '../chat';
import type { ArtisCanvasBridgeState } from './use-artis-canvas-bridge';
import { useAgentCanvasRequests } from './use-agent-canvas-requests';

const staleSnapshot: CanvasSnapshot = {
  protocolVersion: PROTOCOL_VERSION,
  canvasRevision: 2,
  snapshotId: 'snapshot-current',
  capturedAt: '2026-10-26T00:00:00.000Z',
  document: { elements: [] },
  selection: { selectedIds: [] },
  viewport: { zoom: 1, x: 0, y: 0 },
  capabilities: { commands: [], readOnly: false, maxCommands: 0 },
};

const renderMessage = {
  runId: 'run-1',
  events: [{
    protocolVersion: PROTOCOL_VERSION,
    runId: 'run-1',
    eventId: 1,
    occurredAt: '2026-10-26T00:00:00.000Z',
    type: 'agent',
    payload: {
      type: 'canvas_render_request',
      request: { requestId: 'render-1', canvasRevision: 1, snapshotId: 'snapshot-old', itemIds: ['item-1'] },
    },
  }],
};

describe('useAgentCanvasRequests', () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('refreshes the agent context before returning a stale render result', async () => {
    const sendCanvasContext = vi.fn(async () => {});
    const sendCanvasRenderResult = vi.fn(async () => {});
    const renderCanvas = vi.fn(async () => undefined);
    const agent = {
      projectId: 'project-1', conversationId: 'conversation-1',
      activeRun: { runId: 'run-1', status: 'running' }, messages: [renderMessage],
      sendCanvasContext, sendCanvasRenderResult,
    } as unknown as AgentRunState;
    const bridge = {
      getSnapshot: vi.fn(async () => staleSnapshot),
      subscribe: () => () => undefined,
    };
    const canvas = {
      bridge, renderCanvas, getCanvasExportService: () => undefined,
    } as unknown as ArtisCanvasBridgeState;

    function Harness () {
      useAgentCanvasRequests(agent, canvas);

      return null;
    }

    await act(async () => { root.render(<Harness />); });

    expect(renderCanvas).not.toHaveBeenCalled();
    expect(sendCanvasContext).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      protocolVersion: PROTOCOL_VERSION,
      runId: 'run-1',
      conversationId: 'conversation-1',
      canvasRevision: staleSnapshot.canvasRevision,
      sequence: 1,
      kind: 'snapshot',
      snapshot: staleSnapshot,
    }));
    expect(sendCanvasContext.mock.invocationCallOrder[0]).toBeLessThan(sendCanvasRenderResult.mock.invocationCallOrder[0]);
    expect(sendCanvasRenderResult).toHaveBeenCalledExactlyOnceWith('run-1', {
      requestId: 'render-1', canvasRevision: 1, snapshotId: 'snapshot-old', errorCode: 'CANVAS_STALE',
    });
  });

  it.each([
    { change: 'selection', firstDelivered: true, expected: 'delta' },
    { change: 'selection', firstDelivered: false, expected: 'snapshot' },
    { change: 'document', firstDelivered: true, expected: 'snapshot' },
  ])('sends $expected for $change after baseline delivered=$firstDelivered', async ({ change, firstDelivered, expected }) => {
    vi.useFakeTimers();
    const selection = { selectedIds: ['title'] };
    const delta: CanvasDelta = change === 'document'
      ? { kind: 'document.changed', canvasRevision: 3, snapshotId: 'doc', affectedElementIds: ['title'], summary: 'Updated title.', origin: 'user' }
      : { kind: 'selection.changed', canvasRevision: 2, snapshotId: 'selection', selection };
    const next = { ...staleSnapshot, canvasRevision: delta.canvasRevision, snapshotId: delta.snapshotId, selection };
    const sendCanvasContext = vi.fn().mockResolvedValue(undefined);

    if (!firstDelivered) { sendCanvasContext.mockRejectedValueOnce(new Error('connection lost')); }
    let publishDelta: (delta: CanvasDelta) => void;
    const agent = {
      projectId: 'project-1', conversationId: 'conversation-1',
      activeRun: { runId: 'run-1', status: 'running' }, messages: [renderMessage],
      sendCanvasContext, sendCanvasRenderResult: vi.fn(),
    } as unknown as AgentRunState;
    const bridge = {
      getSnapshot: vi.fn().mockResolvedValueOnce(staleSnapshot).mockResolvedValue(next),
      subscribe: (listener: typeof publishDelta) => {
        publishDelta = listener;

        return () => undefined;
      },
    };
    const canvas = { bridge, renderCanvas: vi.fn(), getCanvasExportService: () => undefined } as unknown as ArtisCanvasBridgeState;

    function Harness () {
      useAgentCanvasRequests(agent, canvas);

      return null;
    }

    await act(async () => { root.render(<Harness />); });
    expect(sendCanvasContext).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'snapshot', snapshot: staleSnapshot }));
    await act(async () => {
      publishDelta(delta);
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(sendCanvasContext).toHaveBeenNthCalledWith(2, expect.objectContaining(
      expected === 'delta' ? { kind: 'delta', delta } : { kind: 'snapshot', snapshot: next },
    ));
  });

  it('shares a snapshot only within the same run', async () => {
    const duplicateMessage = {
      runId: 'run-1',
      events: ['render-2', 'render-3'].map((requestId, index) => ({
        protocolVersion: PROTOCOL_VERSION,
        runId: 'run-1',
        eventId: index + 1,
        occurredAt: '2026-10-26T00:00:00.000Z',
        type: 'agent',
        payload: {
          type: 'canvas_render_request',
          request: { requestId, canvasRevision: 2, snapshotId: 'snapshot-current', itemIds: ['item-1'] },
        },
      })),
    };
    const sendCanvasRenderResult = vi.fn(async () => {});
    const renderCanvas = vi.fn(async () => 'data:image/png;base64,cG5n');
    let agent = {
      projectId: 'project-1', conversationId: 'conversation-1',
      activeRun: { runId: 'run-1', status: 'running' }, messages: [duplicateMessage],
      sendCanvasRenderResult,
    } as unknown as AgentRunState;
    const bridge = {
      getSnapshot: vi.fn(async () => staleSnapshot),
      subscribe: () => () => undefined,
    };
    const canvas = {
      bridge, renderCanvas, getCanvasExportService: () => undefined,
    } as unknown as ArtisCanvasBridgeState;
    const upload = vi.spyOn(AppClient.prototype, 'uploadCanvasRender').mockResolvedValue({
      protocolVersion: PROTOCOL_VERSION,
      asset: { path: `artis-preview:${'a'.repeat(64)}`, fileName: 'canvas-render.png', mimeType: 'image/png', size: 3 },
    });

    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['png'], { type: 'image/png' }))));

    function Harness () {
      useAgentCanvasRequests(agent, canvas);

      return null;
    }

    await act(async () => { root.render(<Harness />); });

    expect(renderCanvas).toHaveBeenCalledExactlyOnceWith(['item-1'], undefined);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(sendCanvasRenderResult).toHaveBeenNthCalledWith(1, 'run-1', expect.objectContaining({
      requestId: 'render-2', assetPath: `artis-preview:${'a'.repeat(64)}`,
    }));
    expect(sendCanvasRenderResult).toHaveBeenNthCalledWith(2, 'run-1', expect.objectContaining({
      requestId: 'render-3', assetPath: `artis-preview:${'a'.repeat(64)}`,
    }));

    agent = {
      ...agent,
      activeRun: { runId: 'run-2', status: 'completed' },
      messages: [{
        runId: 'run-2',
        events: [{
          ...duplicateMessage.events[0],
          runId: 'run-2',
          payload: {
            type: 'canvas_render_request',
            request: { requestId: 'render-4', canvasRevision: 2, snapshotId: 'snapshot-current', itemIds: ['item-1'] },
          },
        }],
      }],
    } as unknown as AgentRunState;
    await act(async () => { root.render(<Harness />); });

    expect(renderCanvas).toHaveBeenCalledTimes(2);
    expect(upload).toHaveBeenCalledTimes(2);
    expect(sendCanvasRenderResult).toHaveBeenLastCalledWith('run-2', expect.objectContaining({
      requestId: 'render-4', assetPath: `artis-preview:${'a'.repeat(64)}`,
    }));
  });

  it('does not retry or reprocess a render result rejected with a permanent client error', async () => {
    let agent = {
      projectId: 'project-1', conversationId: 'conversation-1',
      activeRun: { runId: 'run-1', status: 'running' }, messages: [renderMessage],
      sendCanvasContext: vi.fn(async () => {}),
      sendCanvasRenderResult: vi.fn().mockRejectedValue(new AppRequestError('INVALID_PROTOCOL_PAYLOAD', 'Invalid payload.', 400)),
    } as unknown as AgentRunState;
    const bridge = {
      getSnapshot: vi.fn(async () => staleSnapshot),
      subscribe: () => () => undefined,
    };
    const canvas = {
      bridge, renderCanvas: vi.fn(async () => undefined), getCanvasExportService: () => undefined,
    } as unknown as ArtisCanvasBridgeState;

    function Harness () {
      useAgentCanvasRequests(agent, canvas);

      return null;
    }

    await act(async () => { root.render(<Harness />); });
    expect(agent.sendCanvasRenderResult).toHaveBeenCalledExactlyOnceWith('run-1', expect.objectContaining({ errorCode: 'CANVAS_STALE' }));

    agent = { ...agent, messages: [...agent.messages] };
    await act(async () => { root.render(<Harness />); });
    expect(agent.sendCanvasRenderResult).toHaveBeenCalledTimes(1);
  });

  it('returns a capture timeout when canvas rendering never settles', async () => {
    vi.useFakeTimers();
    const sendCanvasRenderResult = vi.fn(async () => {});
    const renderCanvas = vi.fn(() => new Promise<string | undefined>(() => {}));
    const agent = {
      projectId: 'project-1', conversationId: 'conversation-1',
      activeRun: { runId: 'run-1', status: 'running' }, messages: [renderMessage],
      sendCanvasRenderResult,
    } as unknown as AgentRunState;
    const bridge = {
      getSnapshot: vi.fn(async () => ({ ...staleSnapshot, canvasRevision: 1, snapshotId: 'snapshot-old' })),
      subscribe: () => () => undefined,
    };
    const canvas = {
      bridge, renderCanvas, getCanvasExportService: () => undefined,
    } as unknown as ArtisCanvasBridgeState;

    function Harness () {
      useAgentCanvasRequests(agent, canvas);

      return null;
    }

    await act(async () => { root.render(<Harness />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });

    expect(sendCanvasRenderResult).toHaveBeenCalledExactlyOnceWith('run-1', {
      requestId: 'render-1', canvasRevision: 1, snapshotId: 'snapshot-old', errorCode: 'CAPTURE_TIMEOUT',
    });
  });
});
