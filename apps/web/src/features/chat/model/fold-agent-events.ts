import { isResourceReference } from '@galacean/artis-app-protocol';
import type { CanvasCommandProposal } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasExportFormat, CanvasExportResult, InteractionRequest, InteractionState, MediaTaskRecord, RunSSEEvent, WorkResults } from '@galacean/artis-app-protocol';
import type { PluginChatBlock } from '@galacean/artis-plugins/web';
import { eventPayload, extensions } from '../../../shared/extensions';
import type { StaticTranslationKey } from '../../../shared/i18n';

export type ChatBlock =
  | { id: string; type: 'work-results'; results: WorkResults }
  | { id: string; type: 'thinking'; content: string; active: boolean; durationMs?: number; startedAt: string }
  | { id: string; type: 'text'; content: string }
  | { id: string; type: 'tool'; name: string; input: unknown; result?: unknown; isError?: boolean; interactionId?: string }
  | { id: string; type: 'proposal'; proposal: CanvasCommandProposal; resolved: boolean }
  | { id: string; type: 'media'; task: MediaTaskRecord; workflowId?: string }
  | { id: string; type: 'interaction'; request: InteractionRequest; state: InteractionState }
  | { id: string; type: 'export'; asset: NonNullable<CanvasExportResult['asset']>; request?: { format: CanvasExportFormat; itemIds: string[] } }
  | PluginChatBlock
  | { id: string; type: 'status'; status: string; message?: string; messageKey?: StaticTranslationKey }
  | { id: string; type: 'error'; code: string; message: string; retryable: boolean }

export function foldAgentEvents (events: RunSSEEvent[]): ChatBlock[] {
  const blocks: ChatBlock[] = [];
  const toolById = new Map<string, Extract<ChatBlock, { type: 'tool' }>>();
  const proposals = new Map<string, Extract<ChatBlock, { type: 'proposal' }>>();
  const mediaById = new Map<string, Extract<ChatBlock, { type: 'media' }>>();
  const pluginBlocks = new Map<string, PluginChatBlock>();
  const interactions = new Map<string, Extract<ChatBlock, { type: 'interaction' }>>();
  const interactionTools = new Map<string, Extract<ChatBlock, { type: 'tool' }>>();
  const alreadyOrdered = events.every((event, index) => index === 0 || events[index - 1].eventId < event.eventId);
  const ordered = alreadyOrdered ? events : [...events].sort((left, right) => left.eventId - right.eventId);
  const terminal = ordered.some(event => event.type === 'end');

  for (const event of ordered) {
    if (event.type === 'error') {
      blocks.push({ id: `error-${event.eventId}`, type: 'error', code: event.payload.code, message: event.payload.message, retryable: Boolean(event.payload.retryable) });
      continue;
    }
    if (event.type === 'diagnostic') {
      blocks.push({ id: `diagnostic-${event.eventId}`, type: 'status', status: 'diagnostic', message: event.payload.message });
      continue;
    }
    if (event.type !== 'agent') {
      continue;
    }
    if (event.payload.type === 'plugin' && extensions) {
      const block = extensions.plugins.pluginChatBlock(event.payload);

      if (block) {
        const existing = pluginBlocks.get(block.id);

        if (existing) { Object.assign(existing, block); } else {
          pluginBlocks.set(block.id, block);
          blocks.push(block);
        }
        continue;
      }
    }
    const payload = eventPayload(event.payload);

    if (payload.type === 'work_results') {
      const previous = blocks.findIndex(block => block.type === 'work-results');
      const block: ChatBlock = { id: 'work-results', type: 'work-results', results: payload.results };

      if (previous < 0) { blocks.push(block); } else { blocks[previous] = block; }
      continue;
    }

    if (payload.type === 'text_delta' || payload.type === 'thinking_delta') {
      const type = payload.type === 'text_delta' ? 'text' : 'thinking';
      const previous = blocks.at(-1);

      if (previous?.type === type) {
        previous.content += payload.delta;
        if (previous.type === 'thinking') {
          previous.durationMs = Math.max(0, Date.parse(event.occurredAt) - Date.parse(previous.startedAt));
        }
      } else if (type === 'text') {
        blocks.push({ id: `text-${event.eventId}`, type, content: payload.delta });
      } else {
        blocks.push({ id: `thinking-${event.eventId}`, type, content: payload.delta, active: false, startedAt: event.occurredAt, durationMs: 0 });
      }
      continue;
    }
    if (payload.type === 'tool_use') {
      const block: Extract<ChatBlock, { type: 'tool' }> = { id: `tool-${event.eventId}`, type: 'tool', name: payload.name, input: payload.input };

      toolById.set(payload.toolUseId, block);
      blocks.push(block);
    } else if (payload.type === 'tool_result') {
      const tool = toolById.get(payload.toolUseId);

      if (tool) {
        tool.result = payload.content; tool.isError = payload.isError;
        const content = payload.content;

        if (tool.name === 'canvas_export' && !payload.isError && content && typeof content === 'object' && !Array.isArray(content)) {
          const asset = (content as { asset?: unknown }).asset;

          if (asset && typeof asset === 'object' && !Array.isArray(asset)) {
            const file = asset as Record<string, unknown>;

            if (typeof file.path === 'string' && isResourceReference(file.path)
              && typeof file.fileName === 'string' && file.fileName.length > 0 && typeof file.mimeType === 'string'
              && typeof file.size === 'number' && Number.isFinite(file.size) && file.size > 0) {
              const input = tool.input && typeof tool.input === 'object' && !Array.isArray(tool.input) ? tool.input as Record<string, unknown> : undefined;
              const format = input?.format;
              const itemIds = input?.itemIds;
              const request = ['png', 'jpeg', 'webp', 'mp4', 'gif', 'ge', 'psd', 'zip'].includes(String(format))
                && Array.isArray(itemIds) && itemIds.length > 0 && itemIds.length <= 20 && itemIds.every(id => typeof id === 'string' && id.length > 0)
                ? { format: format as CanvasExportFormat, itemIds: itemIds as string[] }
                : undefined;

              blocks.push({ id: `export-${event.eventId}`, type: 'export', asset: file as NonNullable<CanvasExportResult['asset']>, ...(request ? { request } : {}) });
            }
          }
        }
      }
      const proposal = proposals.get(payload.toolUseId);

      if (proposal) {
        proposal.resolved = true;
      }
      if (!tool && !proposal) {
        blocks.push({ id: `tool-result-${event.eventId}`, type: 'status', status: 'tool_result', messageKey: 'chat:foldAgentEvents.unmatchedToolResultsReceived' });
      }
    } else if (payload.type === 'canvas_command_proposal') {
      const block: Extract<ChatBlock, { type: 'proposal' }> = { id: `proposal-${event.eventId}`, type: 'proposal', proposal: payload.proposal, resolved: false };

      proposals.set(payload.proposal.proposalId, block);
      blocks.push(block);
    } else if (payload.type === 'media_task') {
      const existing = mediaById.get(payload.task.id);

      if (existing) {
        existing.task = payload.task;
        if (payload.workflowId !== undefined) {
          existing.workflowId = payload.workflowId;
        }
      } else {
        const block: Extract<ChatBlock, { type: 'media' }> = {
          id: `media-${event.eventId}`,
          type: 'media',
          task: payload.task,
          ...(payload.workflowId !== undefined ? { workflowId: payload.workflowId } : {}),
        };

        mediaById.set(payload.task.id, block);
        blocks.push(block);
      }
    } else if (payload.type === 'interaction_requested') {
      const request = payload.interaction;
      const tool = [...blocks].reverse().find((candidate): candidate is Extract<ChatBlock, { type: 'tool' }> =>
        candidate.type === 'tool' && candidate.name === 'interaction_request' && candidate.result === undefined && candidate.interactionId === undefined,
      );

      if (tool) {
        tool.interactionId = request.interactionId;
        interactionTools.set(request.interactionId, tool);
      }
      const block: Extract<ChatBlock, { type: 'interaction' }> = {
        id: `interaction-${request.interactionId}`,
        type: 'interaction',
        request,
        state: 'pending',
      };

      interactions.set(request.interactionId, block);
      blocks.push(block);
    } else if (payload.type === 'interaction_resolved') {
      const interaction = interactions.get(payload.interactionId);

      if (interaction) {
        interaction.state = payload.state;
      }
      const tool = interactionTools.get(payload.interactionId);

      if (tool && tool.result === undefined) {
        tool.result = {
          interactionId: payload.interactionId,
          state: payload.state,
          ...(payload.responseId ? { responseId: payload.responseId } : {}),
        };
      }
    } else if (payload.type === 'status') {
      blocks.push({ id: `status-${event.eventId}`, type: 'status', status: payload.status, ...(payload.message ? { message: payload.message } : {}) });
    }
  }
  const last = blocks.at(-1);

  if (!terminal && last?.type === 'thinking') {
    last.active = true;
  }

  return blocks;
}
