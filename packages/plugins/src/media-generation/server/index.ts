import { fileURLToPath } from 'node:url';
import type { CreateRunRequest } from '@galacean/artis-app-protocol';
import { HTTPError, loadBuiltInSkills } from '@galacean/artis-app-server/plugin';
import type { PluginServices, ServerPlugin } from '@galacean/artis-app-server/plugin';
import { mediaGeneration } from '../manifest.js';
import { createMediaTools } from './tools.js';

function sourceTask(input: CreateRunRequest, media: PluginServices['media']) {
  const { task } = input;

  if (task.kind !== 'plugin' || task.pluginId !== mediaGeneration.id || task.action !== 'regenerate' ||
      typeof task.input.taskId !== 'string' || !task.input.taskId || Object.keys(task.input).length !== 1) {
    throw new HTTPError(400, 'INVALID_PLUGIN_ACTION', 'Expected a completed media task ID.');
  }
  const source = media.get(task.input.taskId);

  if (!source || source.projectId !== input.projectId || source.status !== 'done') {
    throw new HTTPError(404, 'MEDIA_TASK_NOT_FOUND', 'Completed media task not found in this project.');
  }

  return source;
}

export function prepareRegeneration(input: CreateRunRequest, { media, creative }: Pick<PluginServices, 'media' | 'creative'>) {
  const mediaTask = sourceTask(input, media);
  const creativeExecution = creative.createDirectMediaSession({
    projectId: input.projectId,
    conversationId: input.conversationId,
    brief: {
      schemaVersion: 1, scenarioId: 'image', scenarioVersion: 1,
      facts: [
        { key: 'goal', value: mediaTask.request.prompt, source: 'user-explicit', needsConfirmation: false },
        { key: 'quantity', value: 1, source: 'user-explicit', needsConfirmation: false },
      ],
    },
    clientRequestId: input.clientRequestId,
  });

  return { creativeExecution, hiddenInstruction: `The user clicked regenerate on a completed media task; this click already authorizes one new generation with the original parameters, preserving the original asset. Call media_generate with a new clientRequestId and exactly these parameters, without changing model, prompt, references, or options. Deliver as usual; add images and videos to the canvas.\n${JSON.stringify({ surface: mediaTask.surface, providerId: mediaTask.providerId, model: mediaTask.model, ...mediaTask.request })}` };
}

export const mediaGenerationPlugin: ServerPlugin = {
  manifest: mediaGeneration,
  async activate(services) {
    const failedReferences = new Map<string, Set<string>>();

    return {
      skills: await loadBuiltInSkills(fileURLToPath(new URL('../skills/', import.meta.url))),
      tools: createMediaTools(services, failedReferences),
      prepareTask: request => prepareRegeneration(request, services),
      validate(request) {
        if (request.task.kind === 'plugin' && request.task.pluginId === mediaGeneration.id) { sourceTask(request, services.media); }
      },
      async finish(_project, _conversation, runId) {
        failedReferences.delete(runId);

        return undefined;
      },
    };
  },
};
