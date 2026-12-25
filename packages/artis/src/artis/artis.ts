import { BaseArtis } from './base-artis';
import type { GizmoCommandBinder } from '../core/gizmo/gizmo-command-binder';
import { registerImageCommandBindings } from '../core/gizmo/bindings/media';
import { registerEditingCommandBindings } from '../core/gizmo/bindings';
import { registerImageCommands, registerEditingCommands } from './wiring/register-commands';
import type { RegisterCommandsContext } from './wiring/register-commands';
import type {
  ArtisSnapshot,
  BaseState,
  StateChangeEvent,
  VariantErrorSnapshot,
} from '../core';
import {
  ElementFacade,
  OfficialStateId,
  ArtisStore,
  createStatesByIds,
} from '../core';
import type { ArtisEvents, ArtisOptions, ArtisRunInput, ArtisRecreationInitializer } from './types';

/**
 * Single-page editor using ItemSchema item data; extend {@link BaseArtis} for custom variants.
 * @sealed
 */
export class Artis extends BaseArtis<ArtisRunInput, ArtisEvents> {
  /** Read-only reference to the single-page editing store. */
  declare readonly store: ArtisStore;

  protected override createStore (): ArtisStore {
    return new ArtisStore();
  }

  private elementFacade?: ElementFacade;

  /** @internal */
  protected override registerGizmoBindings (binder: GizmoCommandBinder): void {
    super.registerGizmoBindings(binder);
    registerEditingCommandBindings(binder);
    registerImageCommandBindings(binder, (event, info) => this.emit(event, info));
  }

  /** @internal */
  protected override registerCommands (context: RegisterCommandsContext): void {
    super.registerCommands(context);
    registerEditingCommands(context);
    registerImageCommands(context);
  }

  protected override get geometryEditingEnabled (): boolean {
    return true;
  }

  /** @internal */
  protected override createStates (): BaseState[] {
    return [...super.createStates(), ...createStatesByIds([
      OfficialStateId.IMAGE_CUT, OfficialStateId.IMAGE_EXPAND, OfficialStateId.IMAGE_TEXT_EDIT,
      OfficialStateId.IMAGE_MASK, OfficialStateId.ITEM_CREATE, OfficialStateId.TEXT_EDIT,
    ])];
  }

  /**
   * Preserve state.change tool context: cropping/expansion include pixel bounds, and item creation includes createType.
   * @internal
   */
  protected override onStateChange (event: StateChangeEvent): void {
    const { previousState, currentState, source } = event;
    const isImageCut = currentState.id === OfficialStateId.IMAGE_CUT;
    const isImageExpand = currentState.id === OfficialStateId.IMAGE_EXPAND;
    const isItemCreate = currentState.id === OfficialStateId.ITEM_CREATE;
    let eventSource = source;

    if (isImageCut || isImageExpand) {
      const selectedId = this.selection.getSelectedIds()[0];

      eventSource = {
        ...source,
        box: selectedId === undefined
          ? undefined
          : this.item.getPixelBox(this.item.toElementId(selectedId)),
      };
    }

    if (isItemCreate) {
      eventSource = {
        createType: this.gizmoManager.get('item-create')?.createType,
      };
    }

    this.emit('state.change', previousState, currentState, eventSource);
  }

  /**
   * Capture items and selection independently with fallbacks so one read failure cannot discard other diagnostics.
   * @internal
   * @override
   */
  protected override captureErrorSnapshot (): VariantErrorSnapshot {
    let items: ArtisSnapshot['items'];

    try {
      items = this.item.getItemSchemas(undefined, false);
    } catch {
      items = [];
    }
    let selectedItems: string[];

    try {
      selectedItems = [...(this.editor2D?.getSelection().selectedIds ?? [])];
    } catch {
      selectedItems = [];
    }

    return { variant: 'Artis', snapshot: { items, selectedItems, ruler: this.store.ruler } };
  }

  /** {@inheritDoc BaseArtis.recreate} */
  override recreate (): Promise<Artis> {
    return super.recreate() as Promise<Artis>;
  }

  /**
   * Before the old instance is destroyed, save the current element, hierarchy, and ruler to avoid losing the edited result upon replaying the initial input.
   * @internal
   */
  protected override async captureRecreationInitializer (): Promise<ArtisRecreationInitializer> {
    const input: ArtisRunInput = { ruler: this.store.ruler, items: this.item.getItemSchemas(undefined, true) };

    return next => next.run(input);
  }

  protected override createInstance (container: HTMLElement, options: ArtisOptions): Artis {
    return new Artis(container, options);
  }

  /** Use stable business element IDs to query and modify elements. */
  get element (): ElementFacade {
    return this.elementFacade ??= new ElementFacade(this.item);
  }
}
