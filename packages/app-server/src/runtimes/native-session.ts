import type { TokenUsage } from '@galacean/artis-app-protocol';
import type { AgentSessionPersistence } from '../storage/agent-session-store.js';
import { PROMPT_FORMAT_VERSION, hashRuntimeContext } from './agent-prompt.js';
import type { DeliveredContext } from './agent-prompt.js';
import { canvasCommandContract } from './canvas-context.js';
import type { AgentRuntimeLaunchContext, AgentRuntimeStartInput } from './types.js';

function runtimeModelKey (selection: AgentRuntimeStartInput['runtimeModel']): string | undefined {
  const model = selection?.model === 'default' ? undefined : selection?.model;
  const reasoning = selection?.reasoning === 'default' ? undefined : selection?.reasoning;

  return model !== undefined || reasoning !== undefined ? JSON.stringify({ model: model ?? 'default', reasoning: reasoning ?? 'default' }) : undefined;
}

/** Check if the persisted native session can be reused within the current session boundary and permissions. */
export function nativeSession (options: {
  sessionStore?: AgentSessionPersistence;
  runtimeId: string;
  providerIdentity: string;
  bootstrap: string;
  scopes?: readonly string[];
  input: AgentRuntimeStartInput;
  context: AgentRuntimeLaunchContext;
}) {
  const { sessionStore, runtimeId, providerIdentity, input, context } = options;
  const { conversationId } = input;
  const key = [conversationId, runtimeId, providerIdentity] as const;
  const saved = sessionStore?.get(...key);
  const model = runtimeModelKey(input.runtimeModel);
  const stablePromptHash = hashRuntimeContext(options.bootstrap);
  const contractHash = hashRuntimeContext({
    skills: context.builtInSkills.contentHash,
    plugins: input.pluginContract,
    workspaceInstructions: context.workspaceInstructionsHash,
    scopes: options.scopes ? [...options.scopes].sort() : undefined,
    toolAccess: Boolean(context.toolEnvironment?.ARTIS_TOOL_TOKEN) && Boolean(context.toolEnvironment?.ARTIS_DAEMON_URL),
    capabilities: canvasCommandContract(input.initialCanvasSnapshot.capabilities),
    commands: input.commandCapabilities,
  });
  const previous = saved && context.workspaceRecreated !== true
    && saved.cwd === context.projectCwd && saved.model === model
    && saved.promptFormatVersion === PROMPT_FORMAT_VERSION
    && saved.contractHash === contractHash && saved.stablePromptHash === stablePromptHash
    && saved.lastAssistantMessageId === context.previousAssistantMessageId
    ? saved : undefined;

  return {
    previous,
    // A cancelled or failed turn may already have advanced the provider's thread.
    // Only publish a new checkpoint once the entire turn has succeeded.
    begin () {
      if (saved) { sessionStore?.delete(...key); }
    },
    complete (nativeSessionId: string | undefined, deliveredContext: DeliveredContext, nativeUsage?: TokenUsage) {
      if (nativeSessionId === undefined || nativeSessionId.length === 0 || context.assistantMessageId === undefined || context.assistantMessageId.length === 0) { return; }
      sessionStore?.set({
        conversationId, runtimeId, providerIdentity, nativeSessionId, model,
        cwd: context.projectCwd, lastAssistantMessageId: context.assistantMessageId,
        stablePromptHash, promptFormatVersion: PROMPT_FORMAT_VERSION, contractHash,
        nativeUsage, deliveredContext,
      });
    },
  };
}
