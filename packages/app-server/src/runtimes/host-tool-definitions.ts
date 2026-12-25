import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import {
  parseInteractionRequestDraft,
} from '@galacean/artis-app-protocol';
import { registerProjectTools } from './project-tools.js';
import type { CanvasRepository } from '../storage/canvas-repository.js';
import type { RunService } from '../runs/run-service.js';
import { classifyCreativeError } from '../creative/creative-session-service.js';
import type { CreativeSessionService } from '../creative/creative-session-service.js';
import type { BuiltInSkillCatalog } from '../skills/built-in-skills.js';
import { HostToolError } from './host-tool-registry.js';
import type { HostToolDefinition, HostToolRegistry } from './host-tool-registry.js';
import { createCreativeTools, normalizeCreativeToolInput } from './creative-tools.js';
import {
  createCanvasHostTools,
} from './canvas-host-tools.js';
import {
  createSkillReferenceTool,
  readSkillReference,
} from './canvas-prompt.js';

export type HostToolDefinitionServices = {
  runs: RunService;
  canvases: CanvasRepository;
  creative: CreativeSessionService;
  skills: BuiltInSkillCatalog;
};

function isRecord (value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function onlyKeys (value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key));
}

function mapCreativeToolError (error: unknown): never {
  if (error instanceof HostToolError) {
    throw error;
  }
  const classified = classifyCreativeError(error);

  if (classified) {
    throw new HostToolError(classified.code, classified.status, classified.message);
  }
  throw error;
}

/** Define the available model tools for the current task. */
export function resolveLiveOpenAITool (
  factory: () => Record<string, unknown> | undefined,
  fallbackDescription: string,
): { description: string; inputSchema: Record<string, unknown> } | undefined {
  const liveTool = factory();

  if (!liveTool) {
    return undefined;
  }
  const fn = liveTool.function as Record<string, unknown> | undefined;

  return {
    description: typeof fn?.description === 'string' ? fn.description : fallbackDescription,
    inputSchema: (fn?.parameters as Record<string, unknown>) ?? { type: 'object', additionalProperties: false },
  };
}

/** Adapt the model tool to match the host tool definition. */
export function fromOpenAITool (tool: Record<string, unknown>, domain: HostToolDefinition['domain'], requiredScopes: HostToolDefinition['requiredScopes'], sideEffectLevel: HostToolDefinition['sideEffectLevel'], execute: HostToolDefinition['execute']): HostToolDefinition {
  const functionDefinition = tool.function as Record<string, unknown>;

  return {
    name: String(functionDefinition.name),
    domain,
    requiredScopes,
    sideEffectLevel,
    inputSchema: (functionDefinition.parameters as Record<string, unknown>) ?? { type: 'object', additionalProperties: false },
    description: String(functionDefinition.description ?? ''),
    isAvailable: () => true,
    execute,
  };
}

/** Create a host tool registration table for runtime invocation. */
export function createHostToolRegistry (services: HostToolDefinitionServices): HostToolRegistry {
  const registry = createCanvasHostTools({ runs: services.runs, canvases: services.canvases });

  registerProjectTools(registry, services.runs);
  const skillsFor = (runId: string) => services.runs.skillsFor?.(runId) ?? services.skills;

  registry.register({
    ...fromOpenAITool(createSkillReferenceTool(services.skills), 'skill', [], 'read', async (context, input) => {
      return readSkillReference(skillsFor(context.runId), input);
    }),
    resolve: context => resolveLiveOpenAITool(() => createSkillReferenceTool(skillsFor(context.runId)), 'Read a Skill reference'),
  });

  const creativeScenarios = (runId: string) => services.runs.creativeScenarios?.(runId) ?? [];

  for (const [index, tool] of createCreativeTools().entries()) {
    const functionDefinition = tool.function as Record<string, unknown>;
    const name = String(functionDefinition.name);

    const definition = fromOpenAITool(
      tool,
      'creative',
      name === 'creative_read' ? ['creative:read'] : name === 'interaction_request' ? ['interaction:request'] : ['creative:write'],
      name === 'creative_read' ? 'read' : 'confirmable',
      async (context, input) => {
        try {
          await services.runs.assertToolRunActive(context.runId, context.projectId);
          if (!context.conversationId) {
            throw new HostToolError('TOOL_GRANT_INVALID', 403, 'This tool grant is not bound to a conversation.');
          }
          const run = await services.runs.getRun(context.runId, context.conversationId);

          if (run.projectId !== context.projectId) {
            throw new HostToolError('TOOL_GRANT_INVALID', 403, 'Tool grant project does not match its run.');
          }
          if (name === 'creative_read') {
            if (!isRecord(input) || !onlyKeys(input, [])) {
              throw new HostToolError('CREATIVE_CONTEXT_INVALID', 400, 'Creative context request must be an empty object.');
            }

            return { protocolVersion: PROTOCOL_VERSION, sessions: services.creative.listSessions(context.projectId, run.conversationId) };
          }
          if (name === 'creative_update_brief') {
            const normalizedInput = normalizeCreativeToolInput('creative_update_brief', input);

            if (!isRecord(normalizedInput) || !onlyKeys(normalizedInput, ['sessionId', 'scenarioId', 'scenarioVersion', 'expectedBriefVersion', 'brief']) ||
              !['image', ...creativeScenarios(context.runId).map(scenario => scenario.id)].includes(String(normalizedInput.scenarioId)) || normalizedInput.scenarioVersion !== 1 || !('brief' in normalizedInput)) {
              throw new HostToolError('CREATIVE_BRIEF_INVALID', 400, 'Creative brief update has an unsupported shape.');
            }
            const target = typeof normalizedInput.sessionId === 'string'
              ? services.creative.listSessions(context.projectId, run.conversationId).find(session => session.sessionId === normalizedInput.sessionId)
              : undefined;
            const targetEnded = target !== undefined && target.scenarioId !== normalizedInput.scenarioId &&
              ['delivered', 'failed', 'canceled'].includes(target.state);

            if (typeof normalizedInput.sessionId === 'string' && !targetEnded) {
              if (typeof normalizedInput.expectedBriefVersion !== 'number' || !Number.isInteger(normalizedInput.expectedBriefVersion) || normalizedInput.expectedBriefVersion < 1) {
                throw new HostToolError('BRIEF_VERSION_REQUIRED', 400, 'Updating an existing brief requires its current expectedBriefVersion.');
              }

              return {
                protocolVersion: PROTOCOL_VERSION,
                ...services.creative.updateBrief({
                  sessionId: normalizedInput.sessionId,
                  projectId: context.projectId,
                  conversationId: run.conversationId,
                  expectedBriefVersion: normalizedInput.expectedBriefVersion,
                  content: normalizedInput.brief,
                }),
              };
            }
            const active = services.creative.listSessions(context.projectId, run.conversationId)
              .find(session => !['delivered', 'failed', 'canceled'].includes(session.state));

            if (active) {
              throw new HostToolError('CREATIVE_SESSION_EXISTS', 409, `Reuse active creative session ${active.sessionId} at briefVersion ${active.briefVersion}.`);
            }

            return {
              protocolVersion: PROTOCOL_VERSION,
              ...services.creative.createSession({
                projectId: context.projectId,
                conversationId: run.conversationId,
                scenarioId: normalizedInput.scenarioId as import('@galacean/artis-app-protocol').CreativeScenarioId,
                scenarioVersion: 1,
                initialBrief: normalizedInput.brief,
                runtimeContext: await services.runs.getRunContinuationContext(context.runId, run.conversationId),
              }),
            };
          }
          if (name === 'interaction_request') {
            if (!isRecord(input) || !onlyKeys(input, ['sessionId', 'request']) || typeof input.sessionId !== 'string' || !isRecord(input.request)) {
              throw new HostToolError('INTERACTION_INVALID', 400, 'Interaction request requires a session and request object.');
            }
            const draft = parseInteractionRequestDraft(input.request);
            const runtimeContext = await services.runs.getRunContinuationContext(context.runId, run.conversationId);
            const interaction = services.creative.requestInteraction({
              sessionId: input.sessionId,
              projectId: context.projectId,
              conversationId: run.conversationId,
              sourceRunId: context.runId,
              request: draft,
              runtimeContext,
            });
            const suspendedRun = await services.runs.suspendForInteraction(context.runId, run.conversationId, interaction);

            return { protocolVersion: PROTOCOL_VERSION, interaction, run: suspendedRun };
          }
          throw new Error(`Creative host tool '${name}' is not implemented.`);
        } catch (error) {
          mapCreativeToolError(error);
        }
      },
    );

    registry.register({
      ...definition,
      resolve: context => resolveLiveOpenAITool(() => createCreativeTools(creativeScenarios(context.runId))[index], name),
    });
  }

  return registry;
}
