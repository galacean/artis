/** Used to identify scenarios for selecting the creative workflow. */
export type CreativeScenarioId = string

/** Distinguish between user-defined requirements, answer results, project defaults, and Agent inference or suggestion. */
export type CreativeFactSource = 'user-explicit' | 'user-answer' | 'project-default' | 'agent-inferred' | 'agent-recommended'

type CreativeFactBase = {
  source: CreativeFactSource;
  sourceMessageId?: string;
  responseId?: string;
  needsConfirmation: boolean;
}

/** One fact from the bulletin and its source. */
export type CreativeBriefFact =
  | (CreativeFactBase & { key: 'goal' | 'purpose' | 'audience' | 'visualDirection' | 'subject' | 'copy' | 'size' | 'aspectRatio'; value: string })
  | (CreativeFactBase & { key: 'contentFocus' | 'constraints' | 'referenceAssetIds' | 'acceptanceCriteria' | 'inputAssetIds'; value: string[] })
  | (CreativeFactBase & { key: 'quantity'; value: number })
  | (CreativeFactBase & { key: `${string}.${string}`; value: unknown })

/** Record the need for a brief that outlines the creative objective, known facts, and unconfirmed content. */
export type CreativeBrief = {
  schemaVersion: 1;
  scenarioId: CreativeScenarioId;
  scenarioVersion: 1;
  facts: CreativeBriefFact[];
}

/** The interaction state used during the restoration of the creative session. */
export type CreativeInteractionSnapshot = {
  request: import('./interaction').InteractionRequest;
  state: import('./interaction').InteractionState;
  response?: import('./interaction').InteractionResponse;
}

/** Continue to create as needed: session, requirements briefings, and interaction states. */
export type CreativeSessionSnapshot = {
  sessionId: string;
  scenarioId: CreativeScenarioId;
  scenarioVersion: number;
  state: 'discovering' | 'awaiting_input' | 'executing' | 'delivered' | 'failed' | 'canceled';
  briefVersion: number;
  briefHash: string;
  brief: CreativeBrief;
  interactions: CreativeInteractionSnapshot[];
  executionProgress?: {
    requestedCount: number;
    completedCount: number;
    remainingCount: number;
    completedAssets: { assetName: string; path: string }[];
  };
  updatedAt: number;
}

/** List snapshots returned by existing creative sessions. */
export type CreativeSessionListResponse = {
  protocolVersion: number;
  sessions: CreativeSessionSnapshot[];
}

/** Retain a snapshot of the current interaction progress upon reacquiring the status. */
export type InteractionSnapshotResponse = {
  protocolVersion: number;
  interaction: CreativeInteractionSnapshot;
}

/** The service returns the handling result after receiving the interaction response. */
export type SubmitInteractionResponseResponse = {
  protocolVersion: number;
  responseId: string;
  state: import('./interaction').InteractionState;
  continuationId?: string;
  continuationRun?: import('./api').RunRecord;
  replayed: boolean;
}
