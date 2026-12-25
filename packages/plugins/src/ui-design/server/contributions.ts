import { createHash } from 'node:crypto';
import type { MediaTaskRecord } from '@galacean/artis-app-protocol';
import { CreativeSessionConflictError, HostToolError, fromOpenAITool } from '@galacean/artis-app-server/plugin';
import type { HostToolDefinition, CreativeExecutionContext, PluginServices } from '@galacean/artis-app-server/plugin';
import type { DesignConsultation } from './consultation.js';
import { designEvent } from '../events.js';
import { parseUIDesignRequest } from '../protocol.js';
import type { UIDesignRequest, UIDesignPreferences } from '../protocol.js';
import { UIFileConflictError, UIFileFormatError } from './file-system.js';
import { createUIWorkflowTools } from './ui-workflow-tools.js';
import type { UIWorkflowRuntimeContext } from './project-file-store.js';
import type { UIWorkflowService, UIWorkflowResult } from './workflow-service.js';
import { uiDesign, workflowTools } from '../manifest.js';

export function toRuntimeWorkflowContext (workflow: UIWorkflowRuntimeContext): UIWorkflowRuntimeContext {
  const { pendingAction } = workflow;

  return {
    workflowId: workflow.workflowId, stateVersion: workflow.stateVersion,
    stage: workflow.stage, status: workflow.status, draftCursor: workflow.draftCursor,
    designSystemSnapshotId: workflow.designSystemSnapshotId, mediaTaskId: workflow.mediaTaskId,
    pendingAction: pendingAction && {
      actionId: pendingAction.actionId, type: pendingAction.type, stateVersion: pendingAction.stateVersion,
    },
  };
}

function mediaTaskSnapshotSignature (task: MediaTaskRecord): string {
  const latest = task.progress.at(-1);
  const normalizedMessage = latest ? latest.message.replace(/elapsed\s+\d+s/g, 'elapsed Ns') : '';

  return [
    task.status,
    task.file?.path ?? '',
    task.error?.code ?? '',
    task.error?.message ?? '',
    task.usage?.totalTokens ?? '',
    latest?.externalTaskId ?? '',
    typeof latest?.percent === 'number' ? latest.percent : '',
    normalizedMessage,
  ].join('|');
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function onlyKeys (value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key));
}

function requireSafeWorkflowId (value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value)) {
    throw new HostToolError('INVALID_WORKFLOW_ID', 400, 'A safe workflow ID is required.');
  }

  return value;
}

function mapUIToolError (error: unknown): never {
  if (error instanceof HostToolError) {
    throw error;
  }
  if (error instanceof CreativeSessionConflictError) {
    throw new HostToolError(error.code, 409, error.message);
  }
  if (error instanceof UIFileConflictError) {
    throw new HostToolError('UI_STATE_CONFLICT', 409, error.message);
  }
  if (error instanceof UIFileFormatError) {
    throw new HostToolError('INVALID_UI_STATE', 400, error.message);
  }
  throw error;
}

export class UIContributions {
  private readonly uiWorkflowStatusByRun = new Map<string, UIWorkflowResult['workflow']['status']>();
  private readonly publishedWorkflowMediaSignatures = new Map<string, Map<string, string>>();
  constructor(private readonly services: PluginServices & { ui: UIWorkflowService; consultation: DesignConsultation }) {}
  release(runId: string) {
    const status = this.uiWorkflowStatusByRun.get(runId);

    this.uiWorkflowStatusByRun.delete(runId);
    this.publishedWorkflowMediaSignatures.delete(runId);

    return status;
  }

  async bindHTMLCreativeExecution (runId: string, projectId: string, conversationId: string, source:
    | { start: { message: string; request: UIDesignRequest } }
    | { resumeWorkflowId: string }): Promise<CreativeExecutionContext | undefined> {
    const existing = await this.services.runs.getCreativeExecutionContext(runId, projectId);

    if (existing?.scenarioId === 'ui-design' && (!('start' in source) || source.start.request.output === 'html')) {
      return existing;
    }
    let context: CreativeExecutionContext | undefined;

    if ('start' in source) {
      if (source.start.request.output !== 'html') {
        return existing;
      }
      const digest = createHash('sha256').update(JSON.stringify(source.start)).digest('hex').slice(0, 16);

      context = this.services.consultation.ensureUIExecutionContext({
        projectId,
        conversationId,
        create: { clientRequestId: `agent-ui-${runId}-${digest}`, ...source.start },
      });
    } else {
      const sessionId = await this.services.ui.getHTMLCreativeSessionId(projectId, source.resumeWorkflowId);

      context = sessionId !== undefined
        ? this.services.consultation.ensureUIExecutionContext({ projectId, conversationId, sessionId })
        : existing;
    }
    if (context) {
      this.services.runs.bindCreative(runId, context);
    }

    return context;
  }

  async publishUIWorkflowResult (runId: string, result: UIWorkflowResult): Promise<void> {
    const { workflow, artifact, error } = result;

    this.uiWorkflowStatusByRun.set(runId, workflow.status);
    const progressByStage: Record<string, number> = {
      resolve_request: 0.05,
      plan_page: 0.2,
      write_html_chunk: 0.4,
      complete_html: 0.85,
      waiting_media: 0.75,
      failed: 0,
      canceled: 0,
    };

    await this.services.runs.publish(runId, {
      type: 'agent',
      payload: designEvent({
        type: 'ui_workflow',
        workflowId: workflow.workflowId,
        status: workflow.status,
        stage: workflow.stage,
        progress: workflow.status === 'completed' ? 1 : progressByStage[workflow.stage] ?? 0.1,
      }),
    });
    if (workflow.request.output === 'html' && workflow.draftCursor >= 0) {
      await this.services.runs.publish(runId, {
        type: 'agent',
        payload: designEvent({
          type: 'ui_draft',
          workflowId: workflow.workflowId,
          draftRevision: workflow.stateVersion,
          lastChunkIndex: workflow.draftCursor,
          phase: workflow.status === 'completed' ? 'complete' : workflow.status === 'paused' ? 'paused'
            : workflow.status === 'failed' || workflow.status === 'canceled' ? 'error' : 'streaming',
        }),
      });
    }
    if (workflow.status === 'failed' && error) {
      await this.services.runs.publish(runId, {
        type: 'diagnostic',
        payload: { code: error.code, message: error.message },
      });
    }
    if (artifact) {
      const artifactRef = { id: artifact.id, revision: artifact.revision, contentHash: artifact.contentHash };
      const logicalViewport = workflow.request.viewport ?? (workflow.request.device === 'mobile'
        ? { width: 390, height: 844 }
        : { width: 1440, height: 900 });

      await this.services.runs.publish(runId, {
        type: 'agent',
        payload: designEvent({ type: 'ui_artifact', workflowId: workflow.workflowId, artifact, artifactRef, logicalViewport, status: 'planned' }),
      });
    }
    await this.publishUIWorkflowMediaTasks(runId, workflow);
  }

  private async publishUIWorkflowMediaTasks (runId: string, workflow: UIWorkflowResult['workflow']): Promise<void> {
    const getMediaTask = this.services.media?.get?.bind(this.services.media);

    if (!getMediaTask) {
      return;
    }
    const taskIds = [...new Set([
      ...(workflow.htmlMediaTasks?.map(task => task.taskId) ?? []),
      ...(workflow.mediaTaskId ? [workflow.mediaTaskId] : []),
    ])];

    if (taskIds.length === 0) {
      return;
    }
    let signatures = this.publishedWorkflowMediaSignatures.get(runId);

    if (!signatures) {
      signatures = new Map<string, string>();
      this.publishedWorkflowMediaSignatures.set(runId, signatures);
    }
    for (const taskId of taskIds) {
      const task = getMediaTask(taskId);

      if (!task || task.projectId !== workflow.projectId) {
        continue;
      }
      const signature = mediaTaskSnapshotSignature(task);

      if (signatures.get(taskId) === signature) {
        continue;
      }
      signatures.set(taskId, signature);
      await this.services.runs.publish(runId, {
        type: 'agent',
        payload: { type: 'media_task', task, workflowId: workflow.workflowId },
      });
    }
  }

  tools() {
    const definitions: HostToolDefinition[] = [];
    const services = this.services;

    for (const tool of createUIWorkflowTools()) {
      const functionDefinition = tool.function as Record<string, unknown>;
      const name = String(functionDefinition.name);
      const spec = Object.values(workflowTools).find(entry => entry.name === name);

      if (!spec) { throw new Error('Unknown UI tool ' + name); }
      const { action, scopes } = spec;

      definitions.push(fromOpenAITool(tool, uiDesign.id, scopes, action === 'read' ? 'read' : 'confirmable', async (context, input) => {
        try {
          await services.runs.assertToolRunActive(context.runId, context.projectId);
          if (!context.conversationId) {
            throw new HostToolError('TOOL_GRANT_INVALID', 403, 'This tool grant is not bound to a conversation.');
          }
          const run = await services.runs.getRun(context.runId, context.conversationId);

          if (run.projectId !== context.projectId) {
            throw new HostToolError('TOOL_GRANT_INVALID', 403, 'Tool grant project does not match its run.');
          }
          if (!isRecord(input)) {
            throw new HostToolError('INVALID_REQUEST_BODY', 400, 'UI tool input must be a JSON object.');
          }

          if (action === 'read') {
            if ('artifactId' in input || 'revision' in input) {
              if (!onlyKeys(input, ['artifactId', 'revision']) || typeof input.revision !== 'number' || !Number.isSafeInteger(input.revision) || input.revision < 1) {
                throw new HostToolError('INVALID_UI_READ', 400, 'Reading a published version requires artifactId and revision.');
              }
              const id = requireSafeWorkflowId(input.artifactId);
              const { manifest, files } = await services.ui.publishedFiles(context.projectId, id, input.revision);
              const entry = manifest.entry ?? 'DESIGN.md';
              const source = manifest.kind === 'image' ? undefined : files.get(entry)?.toString('utf8');
              const local = await services.runs.deliverPluginVersion(context.runId, context.projectId, id, input.revision, entry, files);

              return {
                artifactId: id, revision: manifest.revision, title: manifest.title, entry, contentHash: manifest.contentHash,
                ...local,
                ...(!local.workspacePath && source !== undefined ? { source: source.slice(0, 16000), truncated: source.length > 16000 } : {}),
              };
            }
            if (!onlyKeys(input, ['workflowId', 'after', 'limit'])) {
              throw new HostToolError('INVALID_UI_READ', 400, 'UI read accepts only workflowId, after, and limit.');
            }
            if (typeof input.workflowId === 'string') {
              const workflowId = requireSafeWorkflowId(input.workflowId);
              const after = typeof input.after === 'number' && Number.isInteger(input.after) ? input.after : -1;
              const limit = typeof input.limit === 'number' && Number.isInteger(input.limit) ? input.limit : 1;

              return await services.ui.readWorkflowContext(context.projectId, workflowId, context.runId, after, limit);
            }

            return await services.ui.readConversationContext(context.projectId, run.conversationId);
          }
          if (action === 'start') {
            if (!onlyKeys(input, ['request', 'message']) || typeof input.message !== 'string' || !input.message.trim()) {
              throw new HostToolError('INVALID_UI_REQUEST', 400, 'UI start requires request and a non-empty message.');
            }
            let request;

            try {
              const preferences = run.task?.kind === 'agent' ? run.task.pluginPreferences?.[uiDesign.id] as UIDesignPreferences | undefined : undefined;

              if (!input.request || typeof input.request !== 'object' || Array.isArray(input.request)) { throw new Error('Invalid UI request.'); }
              const selected = input.request as Record<string, unknown>;
              const merged = { ...preferences, ...selected };

              if (preferences && selected.device !== undefined && selected.device !== preferences.device && selected.viewport === undefined) {
                delete merged.viewport;
              }
              request = parseUIDesignRequest(merged);
            } catch {
              throw new HostToolError('INVALID_UI_REQUEST', 400, 'UI design request has an unsupported shape.');
            }
            const creativeExecution = await this.bindHTMLCreativeExecution(context.runId, context.projectId, run.conversationId, { start: { message: input.message, request } }) ??
              await services.runs.getCreativeExecutionContext(context.runId, context.projectId);
            const result = await services.ui.start({
              projectId: context.projectId,
              conversationId: run.conversationId,
              runId: context.runId,
              request,
              message: input.message,
              activationSource: 'agent-intent',
              ...(creativeExecution ? { creativeExecution } : {}),
            });

            await this.publishUIWorkflowResult(context.runId, result);

            return result;
          }
          if (action === 'resume') {
            if (!onlyKeys(input, ['workflowId'])) {
              throw new HostToolError('INVALID_UI_RESUME', 400, 'UI resume accepts only workflowId.');
            }
            const workflowId = requireSafeWorkflowId(input.workflowId);
            const creativeExecution = await this.bindHTMLCreativeExecution(context.runId, context.projectId, run.conversationId, { resumeWorkflowId: workflowId }) ??
              await services.runs.getCreativeExecutionContext(context.runId, context.projectId);
            const result = await services.ui.resume(context.projectId, workflowId, context.runId, run.conversationId, creativeExecution);

            await this.publishUIWorkflowResult(context.runId, result);

            return result;
          }
          if (action === 'agent_response') {
            if (!onlyKeys(input, ['workflowId', 'actionId', 'stateVersion', 'response']) || typeof input.actionId !== 'string' || !input.actionId || typeof input.stateVersion !== 'number' || !Number.isInteger(input.stateVersion) || input.stateVersion < 0) {
              throw new HostToolError('INVALID_UI_ACTION', 400, 'UI agent_response requires workflowId, actionId, stateVersion, and response.');
            }
            const workflowId = requireSafeWorkflowId(input.workflowId);
            const result = await services.ui.submitAction(context.projectId, workflowId, context.runId, input.actionId, input.stateVersion, input.response);

            await this.publishUIWorkflowResult(context.runId, result);

            return result;
          }
          throw new Error(`UI host tool '${name}' is not implemented.`);
        } catch (error) {
          mapUIToolError(error);
        }
      }));
    }

    return definitions;
  }
}
