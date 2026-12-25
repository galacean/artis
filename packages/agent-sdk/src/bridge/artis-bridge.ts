import type {
  CanvasCapabilities, CanvasCommandProposal, CanvasCommandResult, CanvasDelta, CanvasSnapshot,
} from '../protocol';
import type { ArtisCanvasAdapter, CanvasBridge, CanvasCommandValidation, CanvasTarget } from './canvas-bridge';
import { executeValidatedCommand, executeValidatedPlan, createRejectedCommandResult } from './command-executor';
import { CommandDispatcher, isAgentCommand } from './command-dispatcher';
import type { CommandDispatchResult } from './command-dispatcher';
import type { CommandAgentMetadata } from './canvas-bridge';
import { buildCanvasSnapshot, buildCanvasSnapshotFromSchemas, diffCanvasDocuments } from './snapshot';
import type { SnapshotOptions } from './snapshot';

/** When creating a canvas bridge instance, the snapshot restrictions, command authorization, and notification settings are used. */
export type ArtisCanvasBridgeOptions = SnapshotOptions & {
  /** Configure custom authorization using the command ID, without redefining built-in commands. */
  agentCommandMetadata?: Readonly<Record<string, CommandAgentMetadata>>;
  /** Cover Agent's canvas capabilities published by the Agent (such as `readOnly`, `maxCommands`). Commands and `atomicCommands` are automatically calculated by commands registered and authorized on the canvas. */
  capabilities?: Partial<CanvasCapabilities>;
  createId?: () => string;
  /** Debounce interval for consecutive document change notifications, defaulting to 200 milliseconds. Update the version immediately on the first change. */
  documentChangeDebounceMs?: number;
  /** The proposed number of items to be retained for verification results and execution acknowledgments is by default 100. */
  maxCachedProposals?: number;
  nowMs?: () => number;
  /** Before executing, convert the protocol parameters into parameters required by the host command. */
  prepareCommandArgs?: (commandId: string, args: Record<string, unknown>) => Record<string, unknown>;
}

/** @hidden */
export const DEFAULT_CANVAS_CAPABILITIES: CanvasCapabilities = {
  commands: [],
  readOnly: false,
  // Multi-command proposals use CommandService.executePlan for synchronous commands only.
  maxCommands: 1,
};

const DEFAULT_DOCUMENT_CHANGE_DEBOUNCE_MS = 200;
const VIEWPORT_EVENT_INTERVAL_MS = 200;

function combineCapabilities (artis: ArtisCanvasAdapter, capabilities?: Partial<CanvasCapabilities>, agentCommandMetadata?: Readonly<Record<string, CommandAgentMetadata>>): CanvasCapabilities {
  const registeredCommands = artis.command.getRegisteredCommands();
  const commands = registeredCommands.filter(commandId => isAgentCommand(artis, commandId, agentCommandMetadata));
  const atomicCommands = (artis.command.getAtomicPlanCommands?.() ?? []).filter(commandId => isAgentCommand(artis, commandId, agentCommandMetadata));

  return {
    ...DEFAULT_CANVAS_CAPABILITIES,
    ...capabilities,
    commands,
    atomicCommands,
    maxCommands: commands.length ? Math.max(0, Math.min(capabilities?.maxCommands ?? 4, artis.command.executePlan && atomicCommands.length ? 4 : 1)) : 0,
  };
}

class ArtisCanvasBridge implements CanvasBridge {
  private readonly listeners = new Set<(delta: CanvasDelta) => void>();
  private readonly documentChangeDebounceMs: number;
  private readonly maxCachedProposals: number;
  private readonly nowMs: () => number;
  private readonly commandDispatcher: CommandDispatcher;
  private canvasRevision = 0;
  private documentChangeTimer: ReturnType<typeof setTimeout> | undefined;
  private pendingAffectedElementIds = new Set<string>();
  private pendingOrigin: 'user' | 'agent' | 'history' | 'system' = 'user';
  private executingAgentCommand = false;
  private collectingPlanChanges = false;
  private readonly planAffectedElementIds = new Set<string>();
  private executionTail: Promise<void> = Promise.resolve();
  private lastViewportEventAt = Number.NEGATIVE_INFINITY;
  private viewportChangeTimer: ReturnType<typeof setTimeout> | undefined;
  private lastSnapshotId = 'snapshot-pending';
  private disposed = false;
  private readonly validatedProposals = new Map<string, { fingerprint: string; result: CommandDispatchResult }>();
  private readonly proposalReceipts = new Map<string, { fingerprint: string; receipt: CanvasCommandResult }>();
  private readonly executingProposals = new Map<string, { fingerprint: string; promise: Promise<CanvasCommandResult> }>();

  private readonly onDocumentChange = (): void => {
    this.queueDocumentChange(this.executingAgentCommand ? 'agent' : 'user');
  };
  private readonly onPropertyChange = (info: { id: string }): void => {
    this.queueDocumentChange(this.executingAgentCommand ? 'agent' : 'user', [info.id]);
  };
  private readonly onHistoryChange = (operation: { type: string }): void => {
    this.queueDocumentChange(operation.type === 'undo' || operation.type === 'redo' ? 'history' : this.executingAgentCommand ? 'agent' : 'user');
  };
  private readonly onSelectionChange = (): void => {
    this.emitSelectionChange();
  };
  private readonly onViewTransform = (): void => {
    this.emitViewportChange();
  };
  private readonly onContextLost = (): void => {
    this.emit({ kind: 'canvas.availability', available: false, reason: 'renderer.contextlost' });
  };
  private readonly onContextRestored = (): void => {
    this.emit({ kind: 'canvas.availability', available: true });
    this.scheduleDocumentChange('system');
  };
  private readonly onArtisDispose = (): void => {
    this.emit({ kind: 'canvas.availability', available: false, reason: 'artis.dispose' });
  };

  constructor (private readonly artis: ArtisCanvasAdapter, private readonly options: ArtisCanvasBridgeOptions) {
    this.documentChangeDebounceMs = options.documentChangeDebounceMs ?? DEFAULT_DOCUMENT_CHANGE_DEBOUNCE_MS;
    this.maxCachedProposals = options.maxCachedProposals ?? 100;
    this.nowMs = options.nowMs ?? Date.now;
    this.commandDispatcher = new CommandDispatcher({
      agentCommandMetadata: options.agentCommandMetadata,
      allowedResourceDomains: options.allowedResourceDomains,
      createId: options.createId,
      resolveProjectAssetURL: options.resolveProjectAssetURL,
    });
    artis.on('scene.datachange', this.onDocumentChange);
    artis.on('item.propertychange', this.onPropertyChange);
    artis.on('history.change', this.onHistoryChange);
    artis.on('selection.change', this.onSelectionChange);
    artis.on('view.transform', this.onViewTransform);
    artis.on('renderer.contextlost', this.onContextLost);
    artis.on('renderer.contextrestored', this.onContextRestored);
    artis.on('artis.dispose', this.onArtisDispose);
  }

  async getSnapshot (options: { detail?: 'summary' | 'full' } = {}): Promise<CanvasSnapshot> {
    return this.readSnapshot(options.detail ?? 'summary');
  }

  async getSnapshotFromSchemas (schemas: unknown[], options: { detail?: 'summary' | 'full' } = {}): Promise<CanvasSnapshot> {
    const snapshot = buildCanvasSnapshotFromSchemas({
      artis: this.artis,
      canvasRevision: this.canvasRevision,
      capabilities: this.getCapabilities(),
      detail: options.detail ?? 'summary',
      options: this.options,
      schemas,
    });

    this.lastSnapshotId = snapshot.snapshotId;

    return snapshot;
  }

  subscribe (listener: (delta: CanvasDelta) => void): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  notifySessionChange (affectedElementIds: string[] = []): void {
    if (this.disposed) {
      return;
    }
    const snapshot = this.readSnapshot('summary');

    this.emit({ kind: 'session.changed', canvasRevision: this.canvasRevision, snapshotId: snapshot.snapshotId, affectedElementIds });
  }

  async validate (proposal: CanvasCommandProposal): Promise<CanvasCommandValidation> {
    const fingerprint = JSON.stringify(proposal);

    if (this.isProposalIdReused(proposal.proposalId, fingerprint)) {
      return this.reusedProposalValidation(proposal);
    }
    const validated = this.commandDispatcher.validate(proposal, this.getPolicyContext());

    this.cacheValidation(proposal.proposalId, fingerprint, validated);

    return validated.validation;
  }

  async execute (proposal: CanvasCommandProposal): Promise<CanvasCommandResult> {
    const fingerprint = JSON.stringify(proposal);

    if (this.isProposalIdReused(proposal.proposalId, fingerprint)) {
      return createRejectedCommandResult(proposal.proposalId, this.readSnapshot('summary'), this.reusedProposalValidation(proposal).commands.map(command => ({
        commandInstanceId: command.commandInstanceId, status: 'rejected', errorCode: command.errorCode,
      })), 'rejected', 'PROPOSAL_ID_REUSED');
    }
    const previousReceipt = this.proposalReceipts.get(proposal.proposalId);

    if (previousReceipt) {
      return previousReceipt.receipt;
    }
    const pending = this.executingProposals.get(proposal.proposalId);

    if (pending) {
      return pending.promise;
    }
    const execution = this.executionTail.then(() => this.executeOnce(proposal));

    this.executionTail = execution.then(() => undefined, () => undefined);
    this.executingProposals.set(proposal.proposalId, { fingerprint, promise: execution });
    try {
      return await execution;
    } finally {
      this.executingProposals.delete(proposal.proposalId);
    }
  }

  private async executeOnce (proposal: CanvasCommandProposal): Promise<CanvasCommandResult> {
    const validation = this.getValidatedProposal(proposal);

    if (this.documentChangeTimer) {
      this.flushDocumentChange();
    }
    const before = this.readSnapshot('summary');

    if (validation.validation.status !== 'valid' || validation.commands.length === 0) {
      const status = validation.validation.status === 'stale' ? 'stale' : validation.validation.status === 'unsupported' ? 'unsupported' : 'rejected';
      const receipt = createRejectedCommandResult(
        proposal.proposalId,
        before,
        validation.validation.commands.map(command => ({
          commandInstanceId: command.commandInstanceId,
          status,
          errorCode: command.errorCode,
        })),
        status,
        status === 'stale' ? 'STALE_CANVAS_REVISION' : validation.validation.commands[0]?.errorCode ?? 'COMMAND_REJECTED',
      );

      this.cacheReceipt(proposal.proposalId, JSON.stringify(proposal), receipt);

      return receipt;
    }

    const commands = validation.commands;
    const isPlan = commands.length > 1;
    const changesDocument = commands.some(command => command.changesDocument);
    let planApplied = false;

    try {
      this.executingAgentCommand = true;
      this.collectingPlanChanges = isPlan;
      const prepared = commands.map(command => ({
        ...command,
        args: this.options.prepareCommandArgs?.(command.command.commandId, command.args) ?? command.args,
      }));
      const execution = prepared.length === 1
        ? await executeValidatedCommand(this.artis, prepared[0])
        : executeValidatedPlan(this.artis, prepared);

      planApplied = isPlan;
      if (isPlan) {
        await Promise.resolve();
        this.collectingPlanChanges = false;
      }
      if (changesDocument && (isPlan || this.canvasRevision === before.canvasRevision)) {
        this.scheduleDocumentChange('agent', [...this.planAffectedElementIds, ...execution.affectedElementIds]);
      }
      this.planAffectedElementIds.clear();
      if (changesDocument) {
        this.flushDocumentChange();
      }
      const snapshot = this.readSnapshot('summary');
      const documentDiff = changesDocument || isPlan ? diffCanvasDocuments(before, snapshot) : undefined;
      const changedElementIds = new Set([...(documentDiff?.createdIds ?? []), ...(documentDiff?.changedIds ?? [])]);
      const changedIds = changesDocument ? snapshot.document.elements.filter(element => changedElementIds.has(element.id)).map(element => element.id) : [];
      const removedIds = changesDocument ? documentDiff?.deletedIds ?? [] : [];
      const affectedElementIds = [...new Set([...execution.affectedElementIds, ...changedIds, ...removedIds])];

      if (execution.commands.length === 1) {
        execution.commands[0].affectedElementIds = affectedElementIds;
      }
      const receipt: CanvasCommandResult = {
        proposalId: proposal.proposalId,
        status: 'applied',
        previousCanvasRevision: before.canvasRevision,
        canvasRevision: snapshot.canvasRevision,
        persistent: changesDocument,
        commands: execution.commands,
        affectedElementIds,
        ...(isPlan ? { beforeSnapshot: before, documentDiff } : {}),
        snapshot,
      };

      this.cacheReceipt(proposal.proposalId, JSON.stringify(proposal), receipt);

      return receipt;
    } catch (error) {
      if (isPlan) {
        await Promise.resolve();
        this.collectingPlanChanges = false;
      }
      const recoveryIncomplete = error instanceof AggregateError || planApplied;

      if (recoveryIncomplete) {
        if (this.canvasRevision === before.canvasRevision) {
          this.scheduleDocumentChange('agent', [...this.planAffectedElementIds, ...commands.flatMap(command => command.affectedElementIds)]);
        }
        if (this.documentChangeTimer) {
          this.flushDocumentChange();
        }
      }
      this.planAffectedElementIds.clear();
      const snapshot = this.readSnapshot('summary');
      const errorCode = error instanceof AggregateError ? 'COMMAND_ROLLBACK_FAILED' : planApplied ? 'COMMAND_RECEIPT_FAILED' : 'COMMAND_EXECUTION_FAILED';
      const receipt = createRejectedCommandResult(proposal.proposalId, before, commands.map(command => ({
        commandInstanceId: command.command.commandInstanceId,
        status: 'failed',
        errorCode,
      })), 'failed', errorCode);

      receipt.canvasRevision = snapshot.canvasRevision;
      receipt.snapshot = snapshot;
      if (isPlan) {
        receipt.beforeSnapshot = before;
        receipt.documentDiff = diffCanvasDocuments(before, snapshot);
        receipt.recovery = { status: recoveryIncomplete ? 'incomplete' : 'rolled-back' };
      }
      if (recoveryIncomplete) {
        receipt.persistent = true;
        receipt.affectedElementIds = [...new Set(commands.flatMap(command => command.affectedElementIds))];
      }
      this.cacheReceipt(proposal.proposalId, JSON.stringify(proposal), receipt);

      return receipt;
    } finally {
      this.collectingPlanChanges = false;
      this.executingAgentCommand = false;
    }
  }

  async locate (target: CanvasTarget): Promise<void> {
    if (this.disposed || this.artis.disposed) {
      return;
    }
    this.artis.command.execute('viewport.fitToItems', { itemIds: target.elementIds ?? [] });
  }

  dispose (): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    if (this.documentChangeTimer) {
      clearTimeout(this.documentChangeTimer);
    }
    if (this.viewportChangeTimer) {
      clearTimeout(this.viewportChangeTimer);
    }
    this.artis.off('scene.datachange', this.onDocumentChange);
    this.artis.off('item.propertychange', this.onPropertyChange);
    this.artis.off('history.change', this.onHistoryChange);
    this.artis.off('selection.change', this.onSelectionChange);
    this.artis.off('view.transform', this.onViewTransform);
    this.artis.off('renderer.contextlost', this.onContextLost);
    this.artis.off('renderer.contextrestored', this.onContextRestored);
    this.artis.off('artis.dispose', this.onArtisDispose);
    this.listeners.clear();
  }

  private readSnapshot (detail: 'summary' | 'full'): CanvasSnapshot {
    const snapshot = buildCanvasSnapshot({
      artis: this.artis,
      canvasRevision: this.canvasRevision,
      capabilities: this.getCapabilities(),
      detail,
      options: this.options,
    });

    this.lastSnapshotId = snapshot.snapshotId;

    return snapshot;
  }

  private scheduleDocumentChange (origin: 'user' | 'agent' | 'history' | 'system', affectedElementIds: string[] = []): void {
    if (this.disposed) {
      return;
    }
    // revision is a concurrency barrier; increment it before debounce so edits cannot let an old proposal execute silently during the debounce window.
    if (!this.documentChangeTimer) {
      this.canvasRevision += 1;
    } else {
      clearTimeout(this.documentChangeTimer);
    }
    this.documentChangeTimer = setTimeout(() => {
      this.flushDocumentChange();
    }, this.documentChangeDebounceMs);
    this.pendingOrigin = origin;
    affectedElementIds.forEach(id => this.pendingAffectedElementIds.add(id));
  }

  private queueDocumentChange (origin: 'user' | 'agent' | 'history' | 'system', affectedElementIds: string[] = []): void {
    if (this.collectingPlanChanges) {
      affectedElementIds.forEach(id => this.planAffectedElementIds.add(id));

      return;
    }
    this.scheduleDocumentChange(origin, affectedElementIds);
  }

  private flushDocumentChange (): void {
    if (this.documentChangeTimer) {
      clearTimeout(this.documentChangeTimer);
    }
    this.documentChangeTimer = undefined;
    if (this.disposed) {
      return;
    }
    this.emit({
      kind: 'document.changed',
      canvasRevision: this.canvasRevision,
      snapshotId: `revision-${this.canvasRevision}`,
      affectedElementIds: [...this.pendingAffectedElementIds],
      summary: `Canvas document changed (${this.pendingAffectedElementIds.size} targeted elements).`,
      origin: this.pendingOrigin,
    });
    this.pendingAffectedElementIds.clear();
    this.pendingOrigin = 'user';
  }

  private emitSelectionChange (): void {
    if (this.disposed) {
      return;
    }
    this.emit({
      kind: 'selection.changed',
      canvasRevision: this.canvasRevision,
      snapshotId: this.lastSnapshotId,
      selection: { selectedIds: this.artis.operations.getActiveItemIds(), focusedGroupId: this.artis.operations.getFocusedGroupId?.(), effectsEditRootId: this.artis.operations.getEffectsEditRootId?.() },
    });
  }

  private emitViewportChange (): void {
    if (this.disposed) {
      return;
    }
    const remaining = VIEWPORT_EVENT_INTERVAL_MS - (this.nowMs() - this.lastViewportEventAt);

    if (remaining > 0) {
      this.viewportChangeTimer ??= setTimeout(() => {
        this.viewportChangeTimer = undefined;
        if (!this.disposed) {
          this.publishViewportChange();
        }
      }, remaining);

      return;
    }
    if (this.viewportChangeTimer) {
      clearTimeout(this.viewportChangeTimer);
      this.viewportChangeTimer = undefined;
    }
    this.publishViewportChange();
  }

  private publishViewportChange (): void {
    this.lastViewportEventAt = this.nowMs();
    const translation = Array.isArray(this.artis.view.translation) ? this.artis.view.translation : this.artis.view.translation.toArray();

    this.emit({
      kind: 'viewport.changed',
      canvasRevision: this.canvasRevision,
      snapshotId: this.lastSnapshotId,
      viewport: { zoom: this.artis.view.zoom, x: translation[0] ?? 0, y: translation[1] ?? 0 },
    });
  }

  private emit (delta: CanvasDelta): void {
    for (const listener of this.listeners) {
      listener(delta);
    }
  }

  private getCapabilities (): CanvasCapabilities {
    return combineCapabilities(this.artis, this.options.capabilities, this.options.agentCommandMetadata);
  }

  private getPolicyContext () {
    const snapshot = this.readSnapshot('full');

    return {
      snapshot,
      artis: this.artis,
    };
  }

  private getValidatedProposal (proposal: CanvasCommandProposal): CommandDispatchResult {
    const validated = this.commandDispatcher.validate(proposal, this.getPolicyContext());

    this.cacheValidation(proposal.proposalId, JSON.stringify(proposal), validated);

    return validated;
  }

  private isProposalIdReused (proposalId: string, fingerprint: string): boolean {
    return [this.validatedProposals.get(proposalId), this.proposalReceipts.get(proposalId), this.executingProposals.get(proposalId)]
      .some(entry => entry && entry.fingerprint !== fingerprint);
  }

  private reusedProposalValidation (proposal: CanvasCommandProposal): CanvasCommandValidation {
    return {
      proposalId: proposal.proposalId, status: 'rejected', canvasRevision: this.canvasRevision, requiresConfirmation: false,
      commands: proposal.commands.map(command => ({ commandInstanceId: command.commandInstanceId, status: 'rejected', errorCode: 'PROPOSAL_ID_REUSED', diff: 'Proposal ID already belongs to a different command.' })),
    };
  }

  private cacheValidation (proposalId: string, fingerprint: string, validation: CommandDispatchResult): void {
    this.validatedProposals.set(proposalId, { fingerprint, result: validation });
    while (this.validatedProposals.size > this.maxCachedProposals) {
      const oldestProposalId = this.validatedProposals.keys().next().value;

      if (!oldestProposalId) {
        break;
      }
      this.validatedProposals.delete(oldestProposalId);
    }
  }

  private cacheReceipt (proposalId: string, fingerprint: string, receipt: CanvasCommandResult): void {
    this.proposalReceipts.set(proposalId, { fingerprint, receipt });
    while (this.proposalReceipts.size > this.maxCachedProposals) {
      const oldestProposalId = this.proposalReceipts.keys().next().value;

      if (!oldestProposalId) {
        break;
      }
      this.proposalReceipts.delete(oldestProposalId);
    }
  }
}

/** Create a Bridge for an already running canvas. It is recommended to reuse an instance for each canvas, calling dispose() before replacing or destroying the canvas. */
export function createArtisCanvasBridge (artis: ArtisCanvasAdapter, options: ArtisCanvasBridgeOptions = {}): CanvasBridge {
  return new ArtisCanvasBridge(artis, options);
}
