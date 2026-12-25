import { randomUUID } from 'node:crypto';
import { HostToolError, resolveLiveOpenAITool } from '@galacean/artis-app-server/plugin';
import type { HostToolDefinition, PluginServices } from '@galacean/artis-app-server/plugin';
import {
  createMediaGenerationTool,
  createMediaRepollTool,
  executeMediaGenerationTool,
  executeMediaRepollTool,
  mediaToolResult,
  MEDIA_GENERATION_TOOL_NAME,
  MEDIA_REPOLL_TOOL_NAME,
  MediaGenerationToolError,
  MediaRepollToolError,
} from './media-tool.js';

export function createMediaTools(services: Pick<PluginServices, 'media' | 'runs'>, failedReferences = new Map<string, Set<string>>()) {
  const tools: HostToolDefinition[] = [];

  // Media tools reflect live user configuration on every list/call rather than freezing startup config.
  const mediaGenerationFallbackDescription = 'Generate or edit image, video, or audio through a user-configured Media Provider.';
  const mediaRepollFallbackDescription = 'Re-poll a previously interrupted media task using its saved provider task ID without creating a new paid submission.';

  tools.push({
    name: MEDIA_GENERATION_TOOL_NAME,
    domain: 'media',
    isError: result => (result as { task: { status: string } }).task.status !== 'done',
    requiredScopes: ['media:generate'],
    sideEffectLevel: 'paid_async',
    description: () => resolveLiveOpenAITool(() => createMediaGenerationTool(services.media), mediaGenerationFallbackDescription)?.description
      ?? mediaGenerationFallbackDescription,
    inputSchema: () => resolveLiveOpenAITool(() => createMediaGenerationTool(services.media), mediaGenerationFallbackDescription)?.inputSchema
      ?? { type: 'object', additionalProperties: false },
    isAvailable: () => Boolean(createMediaGenerationTool(services.media)),
    resolve: () => resolveLiveOpenAITool(() => createMediaGenerationTool(services.media), mediaGenerationFallbackDescription),
    execute: async (context, input) => {
      const references = (input as { inputAssetPaths?: unknown } | null)?.inputAssetPaths;
      const requested = new Set<string>(Array.isArray(references) ? references.filter((value): value is string => typeof value === 'string') : []);
      const missing = [...failedReferences.get(context.runId) ?? []].filter(path => !requested.has(path));

      if (missing.length) {
        throw new HostToolError('MEDIA_REFERENCE_DROPPED', 400, `Retry with the original inputAssetPaths (${missing.join(', ')}). Never silently downgrade to text-only generation.`);
      }
      let activeTaskId: string | undefined;
      const onAbort = (): void => {
        if (activeTaskId && context.signal?.reason !== 'suspended') {
          void services.media.cancelTasksAndWait([activeTaskId]).catch(error => console.warn('Could not cancel media task', error));
        }
      };

      context.signal?.addEventListener('abort', onAbort, { once: true });
      try {
        const task = await executeMediaGenerationTool({
          runId: context.runId,
          clientRequestId: context.toolCallId ? `${context.runId}-${context.toolCallId}` : randomUUID(),
          draft: input,
          mediaService: services.media,
          projectId: context.projectId,
          assertRunCanPerformSideEffects: () => services.runs.assertToolRunActive(context.runId, context.projectId),
          getCreativeExecutionContext: () => services.runs.getCreativeExecutionContext(context.runId, context.projectId),
          isCancelled: () => Boolean(context.signal?.aborted),
          onTask: async nextTask => {
            activeTaskId = nextTask.status === 'queued' || nextTask.status === 'running' ? nextTask.id : undefined;
            await services.runs.recordMediaTask(context.runId, context.projectId, nextTask);
          },
        });

        if (!task) {
          throw new HostToolError('MEDIA_CANCELLED', 499, 'Media generation was cancelled.');
        }

        if (task.status === 'done') {
          failedReferences.delete(context.runId);
        } else if (requested.size) {
          failedReferences.set(context.runId, requested);
        }

        return mediaToolResult(task, await services.runs.deliverResource(context.runId, context.projectId, task.file?.path));
      } catch (error) {
        if (error instanceof MediaGenerationToolError) {
          const status = error.code === 'PROJECT_NOT_FOUND' ? 404 : 400;

          const code = error.code === 'MISSING_REFERENCES' ? 'MEDIA_MISSING_REFERENCES'
            : error.code === 'INVALID_ARGUMENTS' ? error.code : 'MEDIA_' + error.code;

          throw new HostToolError(code, status, error.message, ['PROJECT_NOT_FOUND', 'REQUEST_REJECTED'].includes(error.code));
        }
        throw error;
      } finally {
        context.signal?.removeEventListener('abort', onAbort);
      }
    },
  });

  tools.push({
    name: MEDIA_REPOLL_TOOL_NAME,
    domain: 'media',
    isError: result => (result as { task: { status: string } }).task.status !== 'done',
    requiredScopes: ['media:repoll'],
    sideEffectLevel: 'paid_async',
    description: () => resolveLiveOpenAITool(() => createMediaRepollTool(services.media), mediaRepollFallbackDescription)?.description
      ?? mediaRepollFallbackDescription,
    inputSchema: () => resolveLiveOpenAITool(() => createMediaRepollTool(services.media), mediaRepollFallbackDescription)?.inputSchema
      ?? { type: 'object', additionalProperties: false },
    isAvailable: () => Boolean(createMediaRepollTool(services.media)),
    resolve: () => resolveLiveOpenAITool(() => createMediaRepollTool(services.media), mediaRepollFallbackDescription),
    execute: async (context, input) => {
      await services.runs.assertToolRunActive(context.runId, context.projectId);
      const record = input as { taskId?: unknown } | undefined;
      const taskId = typeof record?.taskId === 'string' ? record.taskId : '';

      try {
        const task = await executeMediaRepollTool({
          taskId,
          projectId: context.projectId,
          mediaService: services.media,
          isCancelled: () => Boolean(context.signal?.aborted),
          onTask: async nextTask => {
            await services.runs.recordMediaTask(context.runId, context.projectId, nextTask);
          },
        });

        if (!task) {
          throw new HostToolError('MEDIA_CANCELLED', 499, 'Media repoll was cancelled.');
        }

        return mediaToolResult(task, await services.runs.deliverResource(context.runId, context.projectId, task.file?.path));
      } catch (error) {
        if (error instanceof MediaRepollToolError) {
          const status = error.code === 'MEDIA_TASK_NOT_FOUND' ? 404 : 409;

          throw new HostToolError(error.code, status, error.message, true);
        }
        throw error;
      }
    },
  });

  return tools;
}
