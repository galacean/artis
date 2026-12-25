import type { CanvasCommandItemResult, CanvasCommandResult, CanvasSnapshot } from '../protocol';
import type { ArtisCanvasAdapter } from './canvas-bridge';
import type { DispatchedCanvasCommand } from './command-dispatcher';

export type CommandExecutionResult = {
  commands: CanvasCommandItemResult[];
  affectedElementIds: string[];
}

type ExecutedCommand = {
    completion?: Promise<unknown>;
    result?: unknown;
    createdIds?: string[];
    deletedIds?: string[];
    missingIds?: string[];
    finalUrl?: string;
    error?: Error;
}

function appliedResult (command: DispatchedCanvasCommand, executed?: ExecutedCommand): CanvasCommandItemResult {
  const details: Record<string, unknown> = {};

  if (executed?.result && typeof executed.result === 'object') {
    Object.assign(details, executed.result);
  }
  if (executed?.deletedIds) {
    details.deletedIds = executed.deletedIds;
  }
  if (executed?.missingIds) {
    details.missingIds = executed.missingIds;
  }
  if (executed?.createdIds) {
    details.createdIds = executed.createdIds;
  }
  if (command.command.commandId === 'asset.import' || command.command.commandId === 'sprite.createFromCut') {
    details.resourceStatus = executed?.error ? 'failed' : executed?.finalUrl ? 'ready' : 'incomplete';
  }
  let safeDetails: import('../protocol').JSONObject | undefined;

  try {
    if (Object.keys(details).length) {
      safeDetails = JSON.parse(JSON.stringify(details)) as import('../protocol').JSONObject;
    }
  } catch {
    // A command may expose a non-serializable result; the receipt still reports the affected IDs.
  }

  return {
    commandInstanceId: command.command.commandInstanceId,
    status: 'applied',
    affectedElementIds: command.affectedElementIds,
    ...(safeDetails ? { details: safeDetails } : {}),
  };
}

export async function executeValidatedCommand (artis: ArtisCanvasAdapter, command: DispatchedCanvasCommand): Promise<CommandExecutionResult> {
  const executed = artis.command.execute(command.command.commandId, command.args) as ExecutedCommand | undefined;

  await executed?.completion;

  return { commands: [appliedResult(command, executed)], affectedElementIds: command.affectedElementIds };
}

export function executeValidatedPlan (artis: ArtisCanvasAdapter, commands: DispatchedCanvasCommand[]): CommandExecutionResult {
  const plan = artis.command.executePlan?.(commands.map(command => ({ commandId: command.command.commandId, args: command.args })));

  if (plan?.children.length !== commands.length) {
    throw new AggregateError([new Error('The Artis command plan did not return all child commands.')], 'The command plan result cannot prove a complete rollback.');
  }

  return {
    commands: commands.map((command, index) => appliedResult(command, plan.children[index] as ExecutedCommand)),
    affectedElementIds: [...new Set(commands.flatMap(command => command.affectedElementIds))],
  };
}

export function createRejectedCommandResult (
  proposalId: string,
  snapshot: CanvasSnapshot,
  commands: CanvasCommandItemResult[],
  status: 'rejected' | 'stale' | 'failed' | 'unsupported',
  errorCode: string,
): CanvasCommandResult {
  return {
    proposalId,
    status,
    previousCanvasRevision: snapshot.canvasRevision,
    canvasRevision: snapshot.canvasRevision,
    commands,
    affectedElementIds: [],
    snapshot,
    errorCode,
  };
}
