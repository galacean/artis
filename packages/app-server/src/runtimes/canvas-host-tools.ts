import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import {
  parseCanvasInspectRequest,
  parseCanvasReadRequest,
  parseCanvasToolExportRequest,
  parseCanvasToolRenderRequest,
} from '@galacean/artis-app-protocol';
import type { WorkspaceCanvasStore } from '../storage/workspace-canvas-store.js';
import type { RunService } from '../runs/run-service.js';
import { HostToolError, HostToolRegistry } from './host-tool-registry.js';
import type { HostToolDefinition } from './host-tool-registry.js';
import {
  CANVAS_EXPORT_TOOL_NAME,
  CANVAS_GEOMETRY_TOOL_NAME,
  CANVAS_INSPECT_TOOL_NAME,
  CANVAS_LAYER_TREE_TOOL_NAME,
  CANVAS_RENDER_TOOL_NAME,
  CANVAS_SNAPSHOT_TOOL_NAME,
  createCanvasExportTool,
  createCanvasInspectTool,
  createCanvasReadTools,
  createCanvasRenderTool,
} from './canvas-prompt.js';

/** When creating a canvas host tool, you need to inject a service. */
export type CanvasHostToolServices = {
  runs: Pick<RunService, 'assertToolRunActive' | 'readCanvas' | 'requestCanvasRender' | 'requestCanvasExport' | 'getCanvasProposalSchema' | 'requestCanvasProposal'>;
  canvases: Pick<WorkspaceCanvasStore, 'inspect'>;
};

function fromOpenAITool(
  tool: Record<string, unknown>,
  requiredScopes: HostToolDefinition['requiredScopes'],
  sideEffectLevel: HostToolDefinition['sideEffectLevel'],
  execute: HostToolDefinition['execute'],
): HostToolDefinition {
  const functionDefinition = tool.function as Record<string, unknown>;

  return {
    name: String(functionDefinition.name),
    domain: 'canvas',
    requiredScopes,
    sideEffectLevel,
    inputSchema: (functionDefinition.parameters as Record<string, unknown>) ?? { type: 'object', additionalProperties: false },
    description: String(functionDefinition.description ?? ''),
    isAvailable: () => true,
    execute,
  };
}

/** Create a canvas reading and command proposal tool for hosts, supporting command acknowledgments from runtime or host requests. */
export function createCanvasHostTools(services: CanvasHostToolServices): HostToolRegistry {
  const registry = new HostToolRegistry();

  registry.register({
    name: 'canvas_command_proposal',
    domain: 'canvas',
    requiredScopes: ['canvas:propose'],
    sideEffectLevel: 'confirmable',
    timeoutMs: 5 * 60_000,
    description: 'Propose Canvas commands and wait for the authoritative host receipt before reporting an edit as applied. Each commands entry has the envelope {"commandId":"<command id>","args":{...},"targetIds":["optional target ids"]}; command-specific fields belong inside args. The host assigns proposal IDs and command instance IDs. Example: {"intent":"Move an item","risk":"low","requiresConfirmation":false,"commands":[{"commandId":"transform.move","args":{"itemIds":["item-id"],"deltaPosition":[10,0]}}]}. Use the command input schema for exact arguments.',
    inputSchema: context => services.runs.getCanvasProposalSchema(context.runId, context.projectId) ?? { type: 'object' },
    isAvailable: context => services.runs.getCanvasProposalSchema(context.runId, context.projectId) !== undefined,
    execute: (context, input) => services.runs.requestCanvasProposal(context.runId, context.projectId, input, context.signal),
  });

  for (const tool of [createCanvasInspectTool(), ...createCanvasReadTools(), createCanvasRenderTool(), createCanvasExportTool()]) {
    const functionDefinition = tool.function as Record<string, unknown>;
    const name = String(functionDefinition.name);
    const requiredScopes: HostToolDefinition['requiredScopes'] = name === CANVAS_RENDER_TOOL_NAME
      ? ['canvas:render']
      : name === CANVAS_EXPORT_TOOL_NAME
        ? ['canvas:export']
        : ['canvas:inspect'];
    const sideEffectLevel: HostToolDefinition['sideEffectLevel'] = name === CANVAS_INSPECT_TOOL_NAME
      || name === CANVAS_SNAPSHOT_TOOL_NAME
      || name === CANVAS_LAYER_TREE_TOOL_NAME
      || name === CANVAS_GEOMETRY_TOOL_NAME
      ? 'read'
      : 'confirmable';

    const definition = fromOpenAITool(tool, requiredScopes, sideEffectLevel, async (context, input) => {
      await services.runs.assertToolRunActive(context.runId, context.projectId);
      const record = input !== null && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};

      if (name === CANVAS_INSPECT_TOOL_NAME) {
        const result = await services.canvases.inspect(
          context.projectId,
          parseCanvasInspectRequest({ protocolVersion: PROTOCOL_VERSION, ...record }),
        );

        if (!result) {
          throw new HostToolError('CANVAS_NOT_FOUND', 404, 'Canvas not found.');
        }

        return result;
      }
      if (name === CANVAS_SNAPSHOT_TOOL_NAME || name === CANVAS_LAYER_TREE_TOOL_NAME || name === CANVAS_GEOMETRY_TOOL_NAME) {
        return services.runs.readCanvas(
          context.runId,
          context.projectId,
          parseCanvasReadRequest({ protocolVersion: PROTOCOL_VERSION, name, ...record }),
        );
      }
      if (name === CANVAS_RENDER_TOOL_NAME) {
        return services.runs.requestCanvasRender(
          context.runId,
          context.projectId,
          parseCanvasToolRenderRequest({ protocolVersion: PROTOCOL_VERSION, ...record }),
        );
      }
      if (name === CANVAS_EXPORT_TOOL_NAME) {
        return services.runs.requestCanvasExport(
          context.runId,
          context.projectId,
          parseCanvasToolExportRequest({ protocolVersion: PROTOCOL_VERSION, ...record }),
        );
      }
      throw new Error(`Canvas host tool '${name}' is not implemented.`);
    });

    if (name === CANVAS_RENDER_TOOL_NAME) {
      definition.description = 'Request a PNG preview of the current Canvas or the specified items, and wait for its matching host result. The host supplies PNG pixels to visual runtimes. For script access set workspaceFile=true and use the returned workspacePath in this run. A result containing only an errorCode is not an image; on CANVAS_STALE refresh canvas_snapshot and retry. A preview is not a downloadable export.';
    }
    registry.register(definition);
  }

  return registry;
}
