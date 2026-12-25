import type { ResourceErrorDetails } from '../types/resource-error';
import type { AnyArtisErrorInfo } from '../quality/error-monitor/types';

/**
 * The attribute has changed for a single element that has actually been submitted.
 *
 * This type will be emitted in the Command lifecycle event, indicating the elements properties that were actually written by the command.
 */
export type ItemPropertyMutation = {
  /** Type identifier. */
  type: 'item.property';
  /** The ID of the target element. */
  itemId: string;
  /** List of changed attribute keys. */
  propertyKeys: string[];
}

/**
 * The command transaction is the entry point for collecting standard mutations from the underlying write layer.
 *
 * Event consumers can use this to detect element creation, deletion, attribute changes, or scene refreshes.
 */
export type CommandMutation = ItemPropertyMutation
  | {
    /** Type of the type of the element creation change. */
    type: 'item.create';
    /** List of target element IDs. */
    itemIds: string[]; }
  | {
    /** Type of the element removal change. */
    type: 'item.delete';
    /** List of target element IDs. */
    itemIds: string[]; }
  | {
    /** Type of the scene refresh change. */
    type: 'scene.refresh'; }

/**
 * Explicitly pass an asynchronous write path to the mutation record export.
 * @param mutation The entry point for asynchronous writes to elements or scene changes has been submitted.
 */
export type CommandMutationSink = (mutation: CommandMutation) => void

/**
 * A Command phase includes the complete mutation set after the completion settlement.
 *
 * After `completion` settles, changes from asynchronous resource writes appear in `deferredMutations`.
 */
export type CommandMutationBatch = {
  /** List of submitted changes. */
  mutations: CommandMutation[];
  /** List of delayed changes. */
  deferredMutations: CommandMutation[];
}

/**
 * The failure phase of the Command resource.
 *
 * The resource handling phase is preserved to accommodate host extensions, while the built-in phase provides completion.
 */
export type CommandFailureStage =
  | CommandResourceStage
  | (string & {})

/** Command resource stage. */
export enum CommandResourceStage {
  LOAD = 'resource-load',
  REPLACE = 'resource-replace',
  IMPORT = 'asset-import',
}

/** The built-in resource type of the command. */
export enum CommandResourceType {
  IMAGE = 'image',
  VIDEO = 'video',
  EFFECT = 'effect',
  FRAME = 'frame',
  FONT = 'font',
}

/** The built-in category code for a command resource failure. */
export enum CommandFailureCode {
  /** The resource loading failed during the create or copy phase. */
  RESOURCE_LOAD_FAILED = 'resource-load-failed',
  /** The resource replacement or update phase failed. */
  RESOURCE_REPLACE_FAILED = 'resource-replace-failed',
  /** The import of local resources failed. */
  ASSET_IMPORT_FAILED = 'asset-import-failed',
}

/**
 * Retrieve the structured details of the last resource failure.
 */
export type CommandFailureInfo = ResourceErrorDetails & {
  /** The original or normalized error object. */
  error: Error;
  /** Failure category code; Internal failure uses CommandFailureCode, also allowing host extensions. */
  code?: CommandFailureCode | (string & {});
  /** The failure occurred during the resource handling stage. */
  stage?: CommandFailureStage;
  /** The ID of the associated element. */
  itemId?: string;
  /** Failed resource type. */
  assetType?: CommandResourceType | (string & {});
}

/** @internal When the resource layer is not available, the failure context is provided by the command. */
export type CommandFailureContext = Omit<CommandFailureInfo, 'error'>

/** @internal The collection of failed attempts for a single execution; the asynchronous callback holds the current collection, not writing to subsequent stages. */
export type CommandFailureRecorder = {
  failures: CommandFailureInfo[];
  /** Record the original rejected value, reuse the standardized Error from the service and the snapshot of the event from the same operation. */
  record: (error: unknown, context?: CommandFailureContext, reported?: AnyArtisErrorInfo | true, normalizedError?: Error) => CommandFailureInfo;
}

/** The type of the asynchronous completion command. waitForPendingWrites only waits for data to be written, skipping interactive sessions and scene transitions. */
export type CommandCompletionKind = 'write' | 'interaction' | 'navigation'

/**
 * Synchronization of source when executing a command, undoing, or redoing.
 * - skip skips scene write and `scene.datachange`.
 * - Notify subscribers of changes by directly writing data from the editor Store to the `store`.
 * - The `player` should first update the `Store` and then write to the scene, notifying the change.
 */
export type CommandSyncSource = 'skip' | 'store' | 'player'

/** @internal When syncing from the source without a synchronous source, update the Store from the Player first. */
export function getCommandSyncSource (command?: Command): CommandSyncSource {
  return command?.syncSource ?? 'player';
}

/** @internal Merge sync requirements for subcommands based on priority of player, store, and skip. */
export function mergeSyncSources (commands: readonly Command[]): CommandSyncSource {
  let source: CommandSyncSource = 'skip';

  for (const command of commands) {
    const current = getCommandSyncSource(command);

    if (current === 'player') { return 'player'; }
    if (current === 'store') { source = 'store'; }
  }

  return source;
}

/**
 * Supports executing, undoing, redoing, and interactive merging of commands.
 *
 * The business extension returns this structure via `CommandService.registerCommand()`. The command instance should be created by
 * The `CommandService` drives execution, history recording, and lifecycle distribution. Do not call instance methods directly; instead, use the service entry point.
 */
export type Command = {
  /** The command instance ID. */
  readonly id: string;
  /** Command type ID. */
  readonly commandId: string;
  /** Use `player` as the source for scene synchronization. Default behavior is used unless `store` or `skip` is explicitly specified. */
  readonly syncSource?: CommandSyncSource;
  /** Whether to write to history; default is true. */
  readonly isHistorical?: boolean;
  /** Write full interaction logs; default is true. Used to ignore internal technical commands. */
  readonly recordable?: boolean;
  /** Key parameters for error reporting. */
  params?: Record<string, unknown>;
  /** JSON-safe replay parameters and replayable flag. */
  replay?: {
    /** Command-line arguments. */
    args: Record<string, unknown>;
    /** Does the code include replayable parameters. */
    replayable: boolean; };
  /** The synchronous availability phase of the command; the Command can be omitted. */
  ready?: Promise<void>;
  /** The asynchronous completion signal of the command's run-time projection; the Command can be omitted. */
  completion?: Promise<void>;
  /** The type of completion is 'write'. */
  readonly completionKind?: CommandCompletionKind;
  /** The most recent resource failure detail; the resolve/reject semantics of completion are not affected. */
  readonly failure?: CommandFailureInfo;
  /** The current phase failed to collect resources; the command created during the undo is retained for diagnostic purposes, while the redo starts a new cycle. If a batch task is prematurely rejected, the remaining tasks may not have completed. */
  readonly failures?: readonly CommandFailureInfo[];
  /** Write the historical record only after an asynchronous transaction succeeds; used for Commands that may be rolled back during the execution phase. */
  readonly deferHistoryUntilCompletion?: boolean;
  /** Cancel any pending asynchronous tasks; ensure that the ready/completion is settled. */
  cancel?(): void;
  /** Serializing the Command into pure replay parameters. */
  serializeReplay?(): {
    /** Command-line arguments. */
    args: Record<string, unknown>;
    /** Does the code include replayable parameters. */
    replayable: boolean; };
  /** Execute data modification. */
  execute(): void;
  /** Restore the data before the execution. */
  undo(): void;
  /** Re-run the data modification. */
  redo(): void;
  /**
   * Merge subsequent interaction command.
   * @param other Subsequent Command
   * @returns Is the merge successful?
   */
  merge?(other: Command): boolean;
}

/**
 * Create a factory function for the Command.
 *
 * @typeParam A The type of the business parameters received by the factory.
 * @typeParam R The type of the command structure returned by the factory.
 * @param args Command line arguments
 */
export type CommandFactory<A = unknown, R extends Command = Command> = (args: A) => R

/** The Command lifecycle stage; events are dispatched for execution, cancellation, and redo. */
export type CommandPhase = 'execute' | 'undo' | 'redo'

/**
 * Command lifecycle event.
 *
 * The `command` event is used only for reading command identifiers and diagnostic data; business writes should be completed through publicly available command services or Operations.
 */
export type CommandLifecycleEvent = {
  /** Stable run identifier for the Command phase; replay and write-back operations are only associated with this run. */
  runId: number;
  /** Current stage. */
  phase: CommandPhase;
  /** Command example. */
  command: Command;
  /** The error is thrown during the synchronous phase, but the asynchronous result is observed through the `rawCompletion` observer. */
  failed?: boolean;
  /** Command completion; retain rejection, do not use mutation to collect Promise. */
  rawCompletion?: Promise<void>;
  /** The current synchronous transaction has already captured changes from the real write entry. */
  mutations: CommandMutation[];
  /** completion includes the full change, including asynchronous changes. */
  completion: Promise<CommandMutationBatch>;
}
