import { mergeSyncSources } from '../../types';
import type { Command, CommandSyncSource } from '../../types';
import type { CommandRegistry } from '../../registry';

/** The ID of the synchronous command that can be executed within the same rollback transaction. */
export const ATOMIC_PLAN_COMMAND_IDS = [
  'transform.move', 'item.align', 'item.distribute', 'item.reorder', 'item.setVisibility',
  'item.group', 'item.ungroup', 'frame.moveOut', 'frame.layoutMode',
] as const satisfies readonly (keyof CommandRegistry)[];

/** This is the command ID that can be used as an executePlan step. */
export type AtomicPlanCommandId = typeof ATOMIC_PLAN_COMMAND_IDS[number]

/** One step in the same transaction; parameter type corresponds to that step's command ID. */
export type AtomicCommandStep<K extends AtomicPlanCommandId = AtomicPlanCommandId> = {
  [Id in K]: {
    /** The built-in command ID corresponding to the parameter contract. */
    commandId: Id;
    /** The command's business input parameters. */
    args: CommandRegistry[Id]['args'];
  }
}[K]

/** The batch command results returned by executePlan; children are sorted by execution order. */
export type AtomicCommandPlanResult = {
  /** List of sub-command results. */
  children: Command[]; }

/**
 * @internal
 * A synchronous command group recorded as one history entry.
 */
export class AtomicCommandPlan implements Command, AtomicCommandPlanResult {
  readonly id = `commandPlan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  readonly commandId = 'commandPlan';
  private executedChildren: Command[] = [];

  /**
   * Create a transaction without executing its child commands.
   * @param steps Command descriptions in execution order
   * @param createChild Factory that validates and creates each child before execution
   */
  constructor (
    private readonly steps: readonly AtomicCommandStep[],
    private readonly createChild: (step: AtomicCommandStep) => Command,
  ) {}

  /** Return a copy of the successfully executed child command list. */
  get children (): Command[] {
    return [...this.executedChildren];
  }

  get syncSource (): CommandSyncSource {
    return mergeSyncSources(this.executedChildren);
  }

  /** Record the group when at least one executed child participates in history. */
  get isHistorical (): boolean {
    return this.executedChildren.some(child => child.isHistorical !== false);
  }

  /** Execute children in order and roll back attempted children if any command fails. */
  execute (): void {
    const children: Command[] = [];

    try {
      for (const step of this.steps) {
        const child = this.createChild(step);

        children.push(child);
        child.execute();
      }
      this.executedChildren = children;
    } catch (error) {
      this.rollback(children, error);
    }
  }

  /** Undo children in reverse order, restoring attempted changes if undo fails. */
  undo (): void {
    const undone: Command[] = [];

    try {
      for (let index = this.executedChildren.length - 1; index >= 0; index--) {
        const child = this.executedChildren[index];

        undone.push(child);
        child.undo();
      }
    } catch (cause) {
      const failures: unknown[] = [];

      for (let index = undone.length - 1; index >= 0; index--) {
        try {
          undone[index].redo();
        } catch (error) {
          failures.push(error);
        }
      }
      if (failures.length) {
        throw new AggregateError([cause, ...failures], '[Artis] commandPlan undo recovery failed', { cause });
      }
      throw cause;
    }
  }

  /** Redo children in order and roll back attempted changes if redo fails. */
  redo (): void {
    const redone: Command[] = [];

    try {
      for (const child of this.executedChildren) {
        redone.push(child);
        child.redo();
      }
    } catch (error) {
      this.rollback(redone, error);
    }
  }

  /** Serialize child replay data; the group is replayable only when every child is. */
  serializeReplay (): { args: Record<string, unknown>; replayable: boolean } {
    const children = this.executedChildren.map(child => ({
      commandId: child.commandId,
      replay: child.serializeReplay?.() ?? child.replay ?? { args: {}, replayable: false },
    }));

    return { args: { children }, replayable: children.every(child => child.replay.replayable) };
  }

  /**
   * Undo attempted children and rethrow the original error together with rollback failures.
   * @param children Attempted commands in execution order, including the failed command
   * @param cause Error that triggered rollback
   */
  private rollback (children: Command[], cause: unknown): never {
    const failures: unknown[] = [];

    for (let index = children.length - 1; index >= 0; index--) {
      try {
        children[index].undo();
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) {
      throw new AggregateError([cause, ...failures], '[Artis] commandPlan rollback failed');
    }
    throw cause;
  }
}
