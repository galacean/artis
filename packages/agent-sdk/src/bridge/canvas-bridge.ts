import type {
  CanvasBounds,
  CanvasCommandProposal,
  CanvasCommandResult,
  CanvasDelta,
  CanvasSnapshot,
} from '../protocol';

/** When customizing commands to grant authorization, validate parameters, and resolve target rules to the Agent. */
export type CommandAgentMetadata = {
  agentCallable: boolean;
  risk: 'low' | 'medium' | 'high';
  changesDocument: boolean;
  requiresConfirmation: boolean | ((args: Record<string, unknown>) => boolean);
  argsSchema: Record<string, unknown>;
  /** Retrieve the ID of all elements read or written by the command, including nested parameter references, to check the lock status. */
  resolveTargetIds(args: Record<string, unknown>): readonly string[];
}

/** The element or area to be located. */
export type CanvasTarget = {
  elementIds?: string[];
  bounds?: CanvasBounds;
}

/** The verification results before execution, including descriptions of the changes made by each command and confirmation requirements. */
export type CanvasCommandValidation = {
  proposalId: string;
  status: 'valid' | 'rejected' | 'stale' | 'unsupported';
  canvasRevision: number;
  requiresConfirmation: boolean;
  commands: {
    commandInstanceId: string;
    status: 'valid' | 'rejected' | 'stale' | 'unsupported';
    errorCode?: string;
    diff: string;
  }[];
}

/** The interface allows reading snapshots, reviewing proposals, executing commands, and subscribing to changes between the host and the Agent. */
export type CanvasBridge = {
  /** Read the current canvas. By default, returns a summary; specifies `full` to still be limited by snapshot size. */
  getSnapshot(options?: { detail?: 'summary' | 'full' }): Promise<CanvasSnapshot>;
  /** Generate a snapshot using specified element data, current selection, viewport, and capabilities. */
  getSnapshotFromSchemas(schemas: unknown[], options?: { detail?: 'summary' | 'full' }): Promise<CanvasSnapshot>;
  /** Listen for incremental changes and return the function to unsubscribe. */
  subscribe(listener: (delta: CanvasDelta) => void): () => void;
  /** Check the proposal and generate a change justification, without executing the command. */
  validate(proposal: CanvasCommandProposal): Promise<CanvasCommandValidation>;
  /** Execute the proposal. The host should first check the validation result and obtain necessary user confirmation before retrying with the same proposal ID. */
  execute(proposal: CanvasCommandProposal): Promise<CanvasCommandResult>;
  /** Adjust the viewport to display specified elementIds, and the current implementation does not use bounds. */
  locate(target: CanvasTarget): Promise<void>;
  /** Notify the subscriber that the session state has changed, optionally including the ID of the affected elements. */
  notifySessionChange?(affectedElementIds?: string[]): void;
  /** Unbind the canvas event listener and clear the subscription. After calling this function, please do not continue to use this instance. */
  dispose(): void;
}

type BridgeEventMap = {
  'scene.datachange': [unknown];
  'selection.change': [string[]];
  'item.propertychange': [{ id: string; propertyKeys: string[] }];
  'history.change': [{ type: string }];
  'view.transform': [{ zoom: number; translation: [number, number] }];
  'renderer.contextlost': [];
  'renderer.contextrestored': [{ syncFailures: string[] }];
  'artis.dispose': [];
}

/** When integrating a custom canvas into Bridge, you need to provide read, command, and event interfaces. */
export type ArtisCanvasAdapter = {
  readonly disposed?: boolean;
  readonly operations: {
    readonly canUndo?: boolean;
    readonly canRedo?: boolean;
    getItemSchemas(ids?: string[]): unknown[];
    getActiveItemIds(): string[];
    getItemLockState?(id: string): boolean;
    getFocusedGroupId?(): string | undefined;
    getEffectsEditRootId?(): string | undefined;
    getPixelBox?(id: string): unknown;
    getViewBox?(id: string): unknown;
  };
  readonly command: {
    execute(commandId: string, args: Record<string, unknown>): unknown;
    executePlan?(steps: readonly { commandId: string; args: Record<string, unknown> }[]): { children: unknown[] };
    getAtomicPlanCommands?(): string[];
    getRegisteredCommands(): string[];
  };
  readonly view: {
    readonly zoom: number;
    readonly translation: { toArray(): number[] } | number[];
  };
  readonly renderer?: { readonly playing: boolean; readonly time: number; readonly background?: { readonly currentConfig?: Record<string, unknown> } };
  on<K extends keyof BridgeEventMap>(event: K, listener: (...args: BridgeEventMap[K]) => void): void;
  off<K extends keyof BridgeEventMap>(event: K, listener: (...args: BridgeEventMap[K]) => void): void;
}
