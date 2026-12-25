import type { Command, CommandLifecycleEvent } from '../../core/command/types';
import type { CommandTraceEntry, InteractionSnapshot } from '../../core/quality/stats-report/types';

/** Notify the projection consumers of the event when the trajectory changes. */
export type CommandTraceChange =
  | { type: 'append'; entry: CommandTraceEntry }
  /** The `index` is the position in the complete trajectory array at the time of the notification, not a permanent identifier across snapshots. */
  | { type: 'update'; index: number; entry: CommandTraceEntry }
  | { type: 'clear' }

/** Trajectory subscriber. */
export type CommandTraceListener = (change: CommandTraceChange) => void

/** The minimum port that the CommandService observable can be observed. */
export type CommandTraceSource = {
  onCommandLifecycle: (listener: (event: CommandLifecycleEvent) => void) => () => void;
  /** The command history/replay is triggered after the command completes and data is written back, used to refresh the final parameters of the trajectory. */
  addAfterExecute?: (listener: (command: CommandTraceCommand) => void) => () => void;
  /** A lifecycle hook for replay with a `runId`; the old source is optional. */
  addAfterExecuteWithRunId?: (listener: (command: CommandTraceCommand, runId: number) => void) => () => void;
  readonly isInInteraction: boolean;
  /** The current command type that is not being submitted; the old source does not need to provide it. */
  readonly interactionCommandId?: string;
}

/** The complete command trajectory consumed by the on-site report is read-only; no write, delete, or replay operations are performed. */
export type CommandTraceReader = {
  /** Return the closest trajectory entry in chronological order. */
  getRecentEntries (limit: number): readonly CommandTraceEntry[];
  /** Returns the intermediate state projection of the unsubmitted interaction. */
  getInteractionSnapshot (): InteractionSnapshot;
}

/** The minimum input required to execute a Command is allowed. */
export type CommandTraceCommand = Pick<Command, 'commandId' | 'recordable' | 'params' | 'replay' | 'serializeReplay' | 'completion'>
