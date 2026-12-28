import type { Artis, ItemSchema } from '@galacean/artis';
import type { PutCanvasResponse } from '@galacean/artis-app-protocol';
import * as Y from 'yjs';
import { createAppTransport } from '../../shared/api/service-connection';
import { requestId } from '../../shared/request-id';
import { LocalizedError } from '../../shared/i18n';
import type { CanvasSessionOptions, CanvasProposalCapture, CanvasRunCapture } from '../canvas/canvas-session';
import { CollaborationDocument, COMMITTED_ORIGIN, decodeUpdate } from './collaboration-document';
import { CollaborationConnection } from './collaboration-connection';
import type { ConnectionState } from './collaboration-connection';
import { ArtisYjsBinding } from './artis-yjs-binding';

type Options = CanvasSessionOptions & {
  url: string;
  onConnection(state: ConnectionState): void;
  onHistory(): void;
  beforeProject?(items: ItemSchema[]): Promise<void>;
};

/** Workbench persistence, history and conditional Agent commits share one document. */
export class WorkspaceCanvasSession {
  readonly model = new CollaborationDocument();
  private readonly connection: CollaborationConnection;
  private binding?: ArtisYjsBinding;
  private disposed = false;
  private proposalBase?: { version: number; hash: string | null };
  private readonly ownMutations = new Set<string>();

  constructor (private readonly options: Options) {
    this.connection = new CollaborationConnection(this.model.doc, options.url, state => {
      if (this.disposed) {
        return;
      }
      options.onConnection(state);
      options.onStatus(state.error ? 'failed' : state.pending || !state.connected ? 'dirty' : 'saved');
      options.onError(state.error);
    }, mutationId => this.ownMutations.has(mutationId));
    this.model.doc.on('afterTransaction', this.changed);
    this.model.undo.on('stack-item-added', options.onHistory);
    this.model.undo.on('stack-item-popped', options.onHistory);
  }

  private readonly changed = (): void => {
    this.options.onHistory();
  };

  async attach (artis: Artis, root: HTMLElement): Promise<void> {
    await this.connection.waitForIdle();
    if (this.disposed) {
      return;
    }
    this.binding = new ArtisYjsBinding(artis, this.model, this.options.onError, root, { getItems: this.options.getItems, beforeProject: this.options.beforeProject });
    await this.binding.settled();
    // Persist native defaults once, without replacing any existing document field.
    // Undo can then restore explicit defaults instead of leaving stale runtime values.
    const original = this.model.items();
    const rendered = new Map(this.options.getItems().map(item => [item.id, item]));
    const normalized = original.map(item => {
      const defaults = rendered.get(item.id);

      return { ...defaults, ...item, property: { ...defaults?.property, ...item.property } };
    });

    this.model.capture(original, normalized);
    await this.connection.waitForIdle(); await this.binding.settled();
    this.model.undo.clear(); this.options.onHistory();
  }

  async flush (): Promise<void> {
    if (this.proposalBase) {
      return;
    }
    await this.binding?.settled(); this.binding?.capture();
    await this.connection.waitForIdle();
    await this.binding?.settled();
  }

  async captureForRun (): Promise<CanvasRunCapture> {
    await this.flush();
    const saved = await this.options.client.getCanvas(this.options.projectId);
    // Layout defaults can differ from the persisted schema without a document edit.
    // Run context and later render checks must use the same live Bridge projection.
    const snapshot = await this.options.getSnapshot();

    if (!saved.contentHash) {
      throw new LocalizedError('collaboration:workspaceCanvasSession.sharedCanvasHasNotBeenSavedYet');
    }
    this.options.onSnapshot(snapshot);

    return { snapshot, canvasRevision: snapshot.canvasRevision, canvasVersion: saved.version, contentHash: saved.contentHash };
  }

  async beginProposal (): Promise<void> {
    if (this.proposalBase) {
      return;
    }
    await this.flush();
    const saved = await this.options.client.getCanvas(this.options.projectId);

    this.proposalBase = { version: saved.version, hash: saved.contentHash };
    await this.binding?.suspend();
  }

  async finishProposal (): Promise<void> {
    if (!this.proposalBase) {
      return;
    }
    this.proposalBase = undefined;
    try {
      await this.connection.synchronize();
    } finally {
      await this.binding?.resume();
    }
  }

  async captureForProposal (): Promise<CanvasProposalCapture> {
    const items = this.options.getItems();
    // Persisted items omit parentId. Use the same live hierarchy as render
    // checks so an unchanged group retains its snapshot ID after a proposal.
    const snapshot = await this.options.getSnapshot();
    let base = this.proposalBase;

    if (!base) {
      const saved = await this.options.client.getCanvas(this.options.projectId);

      base = { version: saved.version, hash: saved.contentHash };
    }

    const mutationId = requestId();

    this.model.undo.stopCapturing(); this.ownMutations.add(mutationId);
    if (this.ownMutations.size > 100) {
      this.ownMutations.delete(this.ownMutations.values().next().value!);
    }

    return { snapshot, items, mutationId, expectedVersion: base.version, expectedHash: base.hash };
  }

  async markProposalCommitted (capture: CanvasProposalCapture): Promise<void> {
    const response = await createAppTransport().fetch(`${this.options.url}/receipts/${encodeURIComponent(capture.mutationId)}`);

    if (!response.ok) {
      throw new LocalizedError('collaboration:workspaceCanvasSession.unableToConfirmAgentCanvasSubmission');
    }
    const receipt = await response.json() as PutCanvasResponse;

    if (receipt.collaborationUpdate) {
      Y.applyUpdate(this.model.doc, decodeUpdate(receipt.collaborationUpdate), COMMITTED_ORIGIN);
    }
    this.model.undo.stopCapturing();
    await this.connection.synchronize();
  }
  async reconcileProposalConflict (): Promise<boolean> {
    await this.connection.synchronize();

    return false;
  }
  undo (): void {
    this.binding?.capture(); this.model.undo.undo();
  }
  redo (): void {
    this.binding?.capture(); this.model.undo.redo();
  }
  finishGesture (): void {
    this.binding?.capture(); this.model.undo.stopCapturing();
  }
  canUndo (): boolean {
    return this.model.undo.canUndo();
  }
  canRedo (): boolean {
    return this.model.undo.canRedo();
  }
  async settled (): Promise<void> {
    await this.binding?.settled();
  }

  dispose (): void {
    this.disposed = true; this.connection.destroy(); this.binding?.destroy();
    this.model.doc.off('afterTransaction', this.changed);
    this.model.undo.off('stack-item-added', this.options.onHistory); this.model.undo.off('stack-item-popped', this.options.onHistory);
    this.model.destroy();
  }
}
