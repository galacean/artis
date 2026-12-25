/** The runtime description used by the client to choose the execution environment. */
export type AgentRuntimeDescriptor = {
  kind?: 'local-cli' | 'remote-agent' | 'api';
  id: string;
  displayName: string;
  /** The available command names, excluding the path to the local executable file or the start options. */
  command?: string;
  /** When selecting based on the group environment, higher priority is given to values that are smaller. */
  priority?: number;
  /** The image data address or HTTPS address of the icon. Use a generic icon when the image is missing or fails to load. */
  icon?: string;
  protocolVersion: number;
  capabilities: string[];
}

/** The runtime allows for selection of the strength of inference. */
export type AgentRuntimeReasoningOption = {
  id: string;
  label: string;
  description?: string;
}

/** Runtime-provided model options and their optional inference settings. */
export type AgentRuntimeModelOption = {
  id: string;
  label: string;
  defaultReasoningId?: string;
  reasoningOptions?: AgentRuntimeReasoningOption[];
  inputModalities?: string[];
}

/** The model and inference configuration specified when starting the task. */
export type AgentRuntimeModelSelection = {
  model?: string;
  reasoning?: string;
}

/** The current environment can accept the task or the reason it is unavailable. */
export type AgentRuntimeAvailability = {
  runtimeId: string;
  available: boolean;
  /** True while probing; available then holds the last confirmed result. */
  detecting?: boolean;
  reason?: string;
  version?: string;
  /** After runtime availability, allow individual requests to the model list. */
  modelsOnDemand?: boolean;
  models?: AgentRuntimeModelOption[];
  modelsSource?: 'live' | 'fallback';
  reasoningOptions?: AgentRuntimeReasoningOption[];
}

/** The available models and their selection settings. */
export type RuntimeModels = Pick<AgentRuntimeAvailability, 'models' | 'modelsSource' | 'reasoningOptions'>;
