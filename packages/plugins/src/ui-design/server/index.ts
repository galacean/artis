import { fileURLToPath } from 'node:url';
import type { RunTask } from '@galacean/artis-app-protocol';
import { HTTPError, loadBuiltInSkills } from '@galacean/artis-app-server/plugin';
import type { ServerPlugin, PluginServices, PluginInstance } from '@galacean/artis-app-server/plugin';
import { designScenario } from './scenario.js';
import { DesignConsultation } from './consultation.js';
import { parseUIDesignRequest } from '../protocol.js';
import { uiDesign } from '../manifest.js';
import { UIStorage } from './storage.js';
import { UIArtifactFileStore } from './artifact-file-store.js';
import { UIDesignSystemFileStore } from './design-system-file-store.js';
import { UIProjectFileStore } from './project-file-store.js';
import { UIWorkflowService } from './workflow-service.js';
import { createUIArtifactRouter, createDraftRouter } from './ui-artifact-routes.js';
import { UIContributions, toRuntimeWorkflowContext } from './contributions.js';

function parseTask(task: RunTask) {
  if (task.kind === 'plugin' && task.pluginId === uiDesign.id) {
    if (task.action === 'create') { return { action: task.action, request: parseUIDesignRequest(task.input) } as const; }
    if (task.action === 'resume' && typeof task.input.workflowId === 'string' &&
        /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(task.input.workflowId) && Object.keys(task.input).length === 1) {
      return { action: task.action, workflowId: task.input.workflowId } as const;
    }
  }
  throw new HTTPError(400, 'INVALID_PLUGIN_ACTION', 'Invalid design task.');
}

export const uiDesignPlugin: ServerPlugin = {
  manifest: uiDesign,
  async activate(services) {
    const storage = new UIStorage(services.database, services.workspaces.objects, services.views);
    const artifacts = new UIArtifactFileStore(storage);
    const ui = new UIWorkflowService(new UIProjectFileStore(storage), artifacts, new UIDesignSystemFileStore(storage), { mediaService: services.media });
    const consultation = new DesignConsultation(services.database, services.creative);
    const adapter = new UIContributions({ ...services, consultation, ui });

    return {
      scenario: designScenario,
      async importView({ projectId, type, id, title, files }) {
        if (type !== 'ui-design.prototype' || files.length !== 1 || !files[0].name.endsWith('.html')) {
          throw new Error('Expected a self-contained HTML prototype.');
        }
        const { revision, contentHash } = await artifacts.importPrototype(projectId, id, title, files[0].content);
        const artifactRef = { id, revision, contentHash };

        return {
          cardType: 'agent.ui.html',
          extension: {
            artisPublished: artifactRef,
            uiDesign: { schemaVersion: 1, kind: 'html', artifactRef, logicalViewport: { width: 1280, height: 720 }, title },
          },
        };
      },
      async configOptions(projectId) {
        const { designSystems } = projectId ? await ui.readProjectContext(projectId) : await ui.readBuiltInDesignSystems();

        return { designSystem: designSystems.map(system => ({ label: system.name, value: JSON.stringify(system.reference) })) };
      },
      router: createUIArtifactRouter(ui),
      previewRouter: createDraftRouter(ui, true),
      tools: adapter.tools(),
      skills: await loadBuiltInSkills(fileURLToPath(new URL('../skills/', import.meta.url))),
      ...workflowHooks(services, ui, adapter, consultation),
    };
  },
};

export function workflowHooks(services: PluginServices, ui: UIWorkflowService, adapter: UIContributions, consultation: DesignConsultation): PluginInstance {
  return {
    validate({ task }) {
      if (task.kind === 'plugin' && task.pluginId === uiDesign.id) { parseTask(task); }
      if (task.kind === 'agent' && task.pluginPreferences && Object.hasOwn(task.pluginPreferences, uiDesign.id)) {
        const input = parseUIDesignRequest(task.pluginPreferences[uiDesign.id]);

        if (Object.keys(input).some(key => !['output', 'device', 'viewport', 'designSystem'].includes(key))) {
          throw new HTTPError(400, 'INVALID_PLUGIN_PREFERENCES', 'Expected design defaults only.');
        }
      }
    },
    prepareTask({ task, projectId, conversationId, clientRequestId, message }) {
      const parsed = parseTask(task);

      return parsed.action === 'create' ? { creativeExecution: consultation.createDirectUISession({ projectId, conversationId, clientRequestId, message, request: parsed.request }) } : undefined;
    },
    async start({ task, projectId, conversationId, message }, runId, signal) {
      const parsed = parseTask(task);
      const creativeExecution = parsed.action === 'resume'
        ? await adapter.bindHTMLCreativeExecution(runId, projectId, conversationId, { resumeWorkflowId: parsed.workflowId }) ?? await services.runs.getCreativeExecutionContext(runId, projectId)
        : await services.runs.getCreativeExecutionContext(runId, projectId);
      const result = parsed.action === 'create'
        ? await ui.start({ projectId, conversationId, runId, request: parsed.request, message, activationSource: 'explicit-task', creativeExecution })
        : await ui.resume(projectId, parsed.workflowId, runId, conversationId, creativeExecution);

      if (signal.aborted) { await ui.terminateForRun(projectId, conversationId, runId, 'canceled'); } else { await adapter.publishUIWorkflowResult(runId, result); }
      const { status } = result.workflow;

      return {
        context: toRuntimeWorkflowContext(result.workflow),
        terminal: status === 'completed' ? 'completed' : status === 'failed' || status === 'canceled' ? 'failed' : undefined,
      };
    },
    async finish(projectId, conversationId, runId, reason) {
      try {
        const result = await ui.terminateForRun(projectId, conversationId, runId, reason);

        if (result) { await adapter.publishUIWorkflowResult(runId, result); }
      } catch (error) {
        adapter.release(runId);
        throw error;
      }

      return adapter.release(runId);
    },
    cancelConversation: (projectId, conversationId) => ui.cancelConversation(projectId, conversationId),
    async context(projectId) {
      const { designSystems } = projectId ? await ui.readProjectContext(projectId) : await ui.readBuiltInDesignSystems();

      return { designSystems: designSystems.map(({ reference, name, description }) => ({ reference, name, description })) };
    },
    continuation(job) {
      if (job.response.action !== 'submit') { return; }
      const workflowId = ui.findWorkflowIdForRun(job.projectId, job.conversationId, job.interaction.sourceRunId);

      return workflowId === undefined ? undefined : { kind: 'plugin', pluginId: uiDesign.id, action: 'resume', input: { workflowId } };
    },
  };
}
