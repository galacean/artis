import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasCommandResult } from '@galacean/artis-agent-sdk/protocol';
import type { AgentRuntimeAdapter, AgentRuntimeEventSink, AgentRuntimeHandle, AgentRuntimeStartInput } from '@galacean/artis-app-server/runtime';

type ScriptedRuntimeHandle = AgentRuntimeHandle & {
  canceled: boolean;
  pendingProposalId?: string;
  sink: AgentRuntimeEventSink;
}

function createProposal (input: AgentRuntimeStartInput) {
  const targetId = input.initialCanvasSnapshot.selection.selectedIds[0] ?? input.initialCanvasSnapshot.document.elements[0]?.id;

  if (!targetId || !input.commandCapabilities.includes('item.updateProperty')) {
    return undefined;
  }

  return {
    proposalId: `test-${input.runId}-proposal`,
    runId: input.runId,
    baseCanvasRevision: input.initialCanvasSnapshot.canvasRevision,
    intent: `Update ${targetId}.`,
    risk: 'low' as const,
    requiresConfirmation: false,
    commands: [{
      commandId: 'item.updateProperty',
      commandInstanceId: `test-update-${targetId}`,
      args: { itemId: targetId, property: { color: '#1677ff' } },
      targetIds: [targetId],
    }],
  };
}

async function runScript (input: AgentRuntimeStartInput, handle: ScriptedRuntimeHandle): Promise<void> {
  if (input.message === 'fail') {
    await handle.sink.fail('TEST_RUNTIME_ERROR', 'The scripted test runtime failed.');

    return;
  }
  if (input.message === 'delay') {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (handle.canceled) {
    return;
  }
  await handle.sink.emit({ type: 'text_delta', delta: 'The scripted runtime inspected the canvas. ' });
  if (input.message === 'text') {
    await handle.sink.end('completed');

    return;
  }
  const proposal = createProposal(input);

  if (!proposal) {
    await handle.sink.end('completed');

    return;
  }
  handle.pendingProposalId = proposal.proposalId;
  await handle.sink.emit({ type: 'tool_use', toolUseId: proposal.proposalId, name: 'canvas_command_proposal', input: { intent: proposal.intent } });
  await handle.sink.emit({ type: 'canvas_command_proposal', proposal });
}

export const scriptedRuntime: AgentRuntimeAdapter = {
  preparation: { builtInSkills: true },
  descriptor: {
    id: 'test',
    displayName: 'Scripted test runtime',
    protocolVersion: PROTOCOL_VERSION,
    capabilities: ['streaming', 'canvas-command-proposals'],
  },
  async detect () {
    return { runtimeId: 'test', available: true };
  },
  async start (input: AgentRuntimeStartInput, sink: AgentRuntimeEventSink): Promise<AgentRuntimeHandle> {
    const handle: ScriptedRuntimeHandle = { canceled: false, sink };

    void runScript(input, handle).catch(async () => {
      await sink.fail('TEST_RUNTIME_ERROR', 'The scripted test runtime could not complete.');
    });
    handle.receiveCommandResult = async (result: CanvasCommandResult): Promise<void> => {
      if (handle.canceled || result.proposalId !== handle.pendingProposalId) {
        return;
      }
      await sink.emit({ type: 'text_delta', delta: `The canvas command was ${result.status}.` });
      await sink.end('completed');
    };

    return handle;
  },
  async cancel (handle: AgentRuntimeHandle): Promise<void> {
    (handle as ScriptedRuntimeHandle).canceled = true;
  },
};
