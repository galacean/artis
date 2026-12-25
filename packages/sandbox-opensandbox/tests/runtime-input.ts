import type { AgentRuntimeStartInput } from '@galacean/artis-app-server/runtime';

export function runtimeInput(message = 'Continue'): AgentRuntimeStartInput {
  return {
    projectId: 'project-1', conversationId: 'conversation-1', runId: 'run-1', agentId: 'agent',
    task: { kind: 'agent' }, message, locale: 'zh-CN', canvasVersion: 1, canvasContentHash: 'a'.repeat(64),
    commandCapabilities: ['item.create'], transcript: [{ role: 'assistant', content: 'Last answer' }, { role: 'user', content: message }],
    initialCanvasSnapshot: {
      protocolVersion: 1, canvasRevision: 2, snapshotId: 'snapshot', capturedAt: '2026-12-10T00:00:00Z',
      document: { elements: [] }, selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
      capabilities: { commands: ['item.create'], readOnly: false, maxCommands: 1 },
    },
  };
}
