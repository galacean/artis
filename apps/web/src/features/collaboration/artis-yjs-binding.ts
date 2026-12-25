import type { Artis, ItemSchema, CommandMutation } from '@galacean/artis';
import { translate as t } from '../../shared/i18n';
import { ARTIS_ORIGIN, sharedItem } from './collaboration-document';
import type { CollaborationDocument, SharedItem } from './collaboration-document';

/** Shared schema projection: incremental properties and identity-preserving structural updates. */
export class ArtisYjsBinding {
  private baseline: SharedItem[] = [];
  private projecting = false;
  private disposed = false;
  private paused = false;
  private timer?: ReturnType<typeof setTimeout>;
  private tail: Promise<void> = Promise.resolve();
  private readonly unsubscribeCommands: () => void;
  private issuingProjection = false;
  private readonly projectionCommands = new WeakSet<object>();

  constructor (private readonly artis: Artis, private readonly model: CollaborationDocument, private readonly onError: (error: string) => void, private readonly interactionRoot?: HTMLElement, private readonly options: { getItems?(): ItemSchema[]; beforeProject?(items: ItemSchema[]): Promise<void> } = {}) {
    this.baseline = this.read();
    artis.on('scene.datachange', this.changed);
    model.nodes.observeDeep(this.documentChanged);
    this.unsubscribeCommands = artis.command.onCommandLifecycle(event => {
      if (this.issuingProjection) {
        this.projectionCommands.add(event.command);
      }
      const finish = (mutations: CommandMutation[]): void => {
        if (this.disposed || this.paused || this.projectionCommands.has(event.command) || artis.command.interactionCommandId !== undefined) {
          return;
        }
        // A completed non-interactive command is one undo unit. Drag updates stay
        // grouped until CommandService ends its interaction, independent of DOM bubbling.
        model.undo.stopCapturing();
        if (this.projecting) {
          this.captureDuringProjection(mutations);
        } else {
          this.capture();
        }
        model.undo.stopCapturing();
      };

      void event.completion.then(batch => finish(batch.mutations));
    });
    this.project();
  }

  private read (): SharedItem[] {
    return (this.options.getItems?.() ?? this.artis.element.getSchemas()).map(item => sharedItem(item as SharedItem));
  }

  private readonly changed = (): void => {
    if (this.projecting || this.paused || this.disposed || this.timer) {
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = undefined; this.capture();
    }, 50);
  };

  capture (): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.projecting || this.paused || this.disposed) {
      return;
    }
    const current = this.read();
    const previous = this.baseline;

    this.baseline = current;
    this.model.capture(previous, current);
  }

  private readonly documentChanged = (_events: unknown, transaction: { origin: unknown }): void => {
    if (transaction.origin !== ARTIS_ORIGIN || this.projecting) {
      this.project();
    }
  };

  private captureDuringProjection (mutations: CommandMutation[]): void {
    const actual = new Map(this.read().map(item => [item.id, item]));
    const before = this.model.items();
    let after = structuredClone(before);

    for (const mutation of mutations) {
      if (mutation.type === 'item.delete') {
        after = after.filter(item => !mutation.itemIds.includes(item.id));
      }
      if (mutation.type === 'item.create') {
        for (const id of mutation.itemIds) {
          const item = actual.get(id);

          if (item && !after.some(existing => existing.id === id)) {
            after.push(item);
          }
        }
      }
      if (mutation.type === 'item.property') {
        const item = after.find(value => value.id === mutation.itemId); const rendered = actual.get(mutation.itemId);

        if (!item || !rendered) {
          continue;
        }
        for (const key of mutation.propertyKeys) {
          if (Object.hasOwn(rendered.property, key)) {
            item.property[key] = structuredClone(rendered.property[key]);
          } else if (Object.hasOwn(rendered, key)) {
            item[key] = structuredClone(rendered[key]);
          }
        }
      }
      if (mutation.type === 'scene.refresh') {
        const order = [...actual.keys()];

        after.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      }
    }
    this.model.capture(before, after);
  }

  private executeProjection (commandId: string, args: Record<string, unknown>): { completion?: Promise<void> } {
    this.issuingProjection = true;
    try {
      const command = this.artis.command.execute(commandId, args);

      this.projectionCommands.add(command);

      return command;
    } finally {
      this.issuingProjection = false;
    }
  }

  private project (): void {
    this.tail = this.tail.then(async () => {
      if (this.disposed || this.paused) {
        return;
      }
      // Capture in-progress local edits before projecting an arriving remote transaction.
      this.capture();
      this.projecting = true;
      const element = this.interactionRoot ?? this.artis.player.canvas;
      const current = new Map(this.read().map(item => [item.id, item]));
      const desired = this.model.items();
      const ids = new Set(desired.map(item => item.id));
      const selection = this.artis.operations.getActiveItemIds();

      try {
        element.style.pointerEvents = 'none';
        await this.options.beforeProject?.(desired as ItemSchema[]);
        const currentItems = [...current.values()];
        const commonCurrent = currentItems.filter(item => ids.has(item.id)).map(item => item.id);
        const commonDesired = desired.filter(item => current.has(item.id)).map(item => item.id);
        const structural = JSON.stringify(commonCurrent) !== JSON.stringify(commonDesired) || desired.some(item => {
          const old = current.get(item.id);

          return old ? old.type !== item.type || old.parentId !== item.parentId || JSON.stringify(old.property.children) !== JSON.stringify(item.property.children)
            : item.type === 'group' || item.type === 'frame';
        });

        if (structural) {
          if (current.size) {
            await this.executeProjection('item.delete', { itemIds: [...current.keys()] }).completion;
          }
          if (desired.length) {
            await this.executeProjection('item.create', { schemas: desired }).completion;
          }
          current.clear();
          for (const item of this.read()) {
            current.set(item.id, item);
          }
          for (const item of desired) { if (item.type === 'card') { this.artis.htmlCard.refresh(item.id); } }
        }
        const removed = [...current.keys()].filter(id => !ids.has(id));

        if (removed.length) {
          await this.executeProjection('item.delete', { itemIds: removed }).completion;
          // Removing a group can cascade into children which still exist in the
          // shared document (e.g. collaborative undo). Re-read before upserting.
          current.clear();
          for (const item of this.read()) {
            current.set(item.id, item);
          }
        }
        for (const item of desired) {
          const existing = current.get(item.id);

          if (existing && JSON.stringify(existing.extension ?? {}) === JSON.stringify(item.extension ?? {}) && Object.entries(item).every(([key, value]) => key === 'property'
            ? Object.entries(item.property).every(([propertyKey, propertyValue]) => JSON.stringify(existing.property[propertyKey]) === JSON.stringify(propertyValue))
            : JSON.stringify(existing[key]) === JSON.stringify(value))) {
            continue;
          }

          if (!existing) {
            await this.executeProjection('item.create', { schemas: [item as ItemSchema] }).completion;
          } else {
            const patch = Object.fromEntries(Object.entries(item.property).filter(([key, value]) => JSON.stringify(existing.property[key]) !== JSON.stringify(value)));

            if (Object.keys(patch).length) {
              await this.executeProjection('item.updateProperty', { itemId: item.id, property: patch }).completion;
            }
            const metadata = Object.fromEntries(Object.entries(item).filter(([key, value]) => !['id', 'type', 'property', 'extension', 'parentId', 'schemaVersion'].includes(key) && JSON.stringify(existing[key]) !== JSON.stringify(value)));

            if (Object.keys(metadata).length) {
              await this.executeProjection('item.updateProperty', { itemId: item.id, property: metadata }).completion;
            }
            if (JSON.stringify(existing.extension ?? {}) !== JSON.stringify(item.extension ?? {})) {
              await this.executeProjection('item.updateExtension', { itemId: item.id, mode: 'replace', extension: (item.extension ?? {}) }).completion;
              if (item.type === 'card') { this.artis.htmlCard.refresh(item.id); }
            }
          }
          // Text layout and selected gizmos may change bounds after content/font updates.
          // Reconcile canonical geometry after those effects, never broadcast them as user edits.
          if (item.type !== 'text' && item.type !== 'sprite') {
            continue;
          }
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
          if (this.disposed) {
            return;
          }
          for (let attempt = 0; attempt < 2; attempt++) {
            const rendered = this.artis.operations.getItemSchemas([item.id])[0]?.property as Record<string, unknown> | undefined;
            const geometry = Object.fromEntries(['width', 'height', 'scale', 'rotation', 'position']
              .filter(key => item.property[key] !== undefined && JSON.stringify(rendered?.[key]) !== JSON.stringify(item.property[key]))
              .map(key => [key, item.property[key]]));

            if (!Object.keys(geometry).length) {
              break;
            }
            await this.executeProjection('item.updateProperty', { itemId: item.id, property: geometry }).completion;
            await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
            if (this.disposed) {
              return;
            }
          }
        }
        this.baseline = this.read();
      } finally {
        this.projecting = false;
        element.style.pointerEvents = '';
        if (!this.disposed) {
          this.artis.operations.setSelectedItems(selection.filter(id => ids.has(id)));
        }
      }
    }).catch(error => {
      if (!this.disposed) {
        this.onError(error instanceof Error ? error.message : t('collaboration:artisYjsBinding.canvasUpdateFailed'));
      }
    });
  }

  async settled (): Promise<void> {
    let current: Promise<void>;

    do {
      current = this.tail; await current;
    } while (current !== this.tail);
  }

  async suspend (): Promise<void> {
    await this.settled(); this.capture(); this.paused = true;
  }

  async resume (): Promise<void> {
    this.baseline = this.read(); this.paused = false; this.project(); await this.settled();
  }

  destroy (): void {
    this.disposed = true;
    clearTimeout(this.timer);
    this.artis.off('scene.datachange', this.changed);
    this.unsubscribeCommands();
    this.model.nodes.unobserveDeep(this.documentChanged);
  }
}
