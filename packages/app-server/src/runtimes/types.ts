import type {
  CanvasCommandResult,
  CanvasContextUpdate,
  CanvasSnapshot,
} from '@galacean/artis-agent-sdk/protocol';
import type {
  AgentId,
  AgentRunEventPayload,
  CanvasExportResult,
  CanvasRenderResult,
  AgentRuntimeAvailability,
  AgentRuntimeDescriptor,
  AgentRuntimeModelSelection,
  RuntimeModels,
  AssetAttachment,
  RunTask,
  SupportedLocale,
} from '@galacean/artis-app-protocol';
import type { WorkspaceInstructionFormat } from '@galacean/artis-workspace';
import type { BuiltInSkillCatalog } from '../skills/built-in-skills.js';
import type { ProjectRestoration } from '../workspaces/checkpoints.js';

/** Server-authored facts use the existing context channel, never browser input. */
export type AgentCanvasContextUpdate = CanvasContextUpdate & {
  projectRestoration?: ProjectRestoration;
  persistedCanvas?: { version: number; contentHash: string };
};

/** The session, messages, canvas, models, and command capabilities required to execute the task. */
export type AgentRuntimeStartInput = {
  runId: string;
  projectId: string;
  conversationId: string;
  agentId: AgentId;
  task: RunTask;
  pluginContext?: unknown;
  pluginInstructions?: string;
  pluginContract?: string;
  message: string;
  locale?: SupportedLocale;
  /** Only for agent, not included in the conversation log. */
  hiddenInstruction?: string;
  initialCanvasSnapshot: CanvasSnapshot;
  canvasVersion: number;
  canvasContentHash: string;
  projectRestoration?: ProjectRestoration;
  commandCapabilities: string[];
  modelConfigRef?: string;
  runtimeModel?: AgentRuntimeModelSelection;
  transcript: { role: 'user' | 'assistant'; content: string }[];
  attachments?: AssetAttachment[];
}

/** The interface allows submitting events, failure information, and end status in sequence to the host at runtime. */
export type AgentRuntimeEventSink = {
  /** Transmit a business event to the host for transformation and then to the client. */
  emit (payload: AgentRunEventPayload): Promise<void>;
  /** Report failure by business error code; allow retry if permitted. */
  fail (code: string, message: string, retryable?: boolean): Promise<void>;
  /** This report covers the suspension, completion, or failure of the current round. */
  end (reason: 'suspended' | 'completed' | 'failed'): Promise<void>;
}

/** The handle returned by a single run, which receives canvas changes and host execution callbacks, and marks the target task upon cancellation. */
export type AgentRuntimeHandle = {
  requestCanvasProposal?(draft: unknown, signal?: AbortSignal): Promise<unknown>;
  receiveCanvasContext?(update: AgentCanvasContextUpdate): Promise<void>;
  receiveCommandResult?(result: CanvasCommandResult): Promise<void>;
  receiveCanvasRenderResult?(result: CanvasRenderResult): Promise<void>;
  receiveCanvasExportResult?(result: CanvasExportResult): Promise<void>;
}

/** Host provides the working directory, built-in skills, and execution context for this startup. */
export type AgentRuntimeLaunchContext = {
  /** The server is specifically designed to use the result of the current startup probe, not to use the browser input or the old discovery cache. */
  availability?: Readonly<AgentRuntimeAvailability>;
  invalidateAvailability?(): void;
  builtInSkills: BuiltInSkillCatalog;
  projectCwd: string;
  workspaceInstruction?: string;
  workspaceInstructionsHash?: string;
  workspaceFeedback?: string;
  workspaceRecreated?: boolean;
  finalizeWorkspace?(): Promise<void>;
  assistantMessageId?: string;
  previousAssistantMessageId?: string;
  toolEnvironment?: NodeJS.ProcessEnv;
  assertRunCanPerformSideEffects? (): Promise<void>;
  getCreativeExecutionContext? (): Promise<{ sessionId: string; briefVersion: number } | undefined>;
}

/** Adapter for integrating with a custom Agent execution environment, responsible for capability detection, startup, cancellation, and optional task recovery. */
export type AgentRuntimeAdapter = {
  descriptor: AgentRuntimeDescriptor;
  /** The workspace and built-in skills to be executed before the process are declared. The work directory is configured separately from the native skill discovery. */
  preparation?: {
    workspace?: { provider: string; instructionFormat: WorkspaceInstructionFormat; toolsOnly?: boolean };
    builtInSkills?: boolean;
  };
  /** Check the environment to determine if it can run. If not, provide the reason. */
  detect (): Promise<AgentRuntimeAvailability>;
  /** This function returns the models and inference options that are allowed to be selected in this execution environment. */
  listModels?(): Promise<RuntimeModels>;
  /** Start the task and return the handle of the current run. Send progress and termination events to the sink. */
  start (input: AgentRuntimeStartInput, sink: AgentRuntimeEventSink, context: AgentRuntimeLaunchContext): Promise<AgentRuntimeHandle>;
  /** Attempt to resume an ongoing task by ID, returning `undefined` on failure. */
  recover?(runId: string, sink: AgentRuntimeEventSink, context: AgentRuntimeLaunchContext): Promise<AgentRuntimeHandle | undefined>;
  /** Stop the associated task of the target handle and clean up the executed resources for the given reason. */
  cancel (handle: AgentRuntimeHandle, reason?: 'suspended' | 'failed' | 'canceled'): Promise<void>;
}
