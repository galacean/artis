import { rulerConfig, resizeSelectionConfig, Vector2, Box2, TextEditMode, RichTextEditMode } from '../../shared';
import type {
  RulerActionEvent,
  GizmoRichTextInputEvent,
  Editor2D,
  GizmoActionEvent,
  GizmoTextInputEvent,
  GizmoVideoPlayEvent,
  LoadingManagerChange,
  ResizeSelectionBehavior,
  GizmoSpriteTextClickEvent,
} from '../../shared';
import type { TextContentData } from '../command/commands/text/text-update-content-command';
import type { BaseStore } from '../store';
import type { CommandService } from '../command';
import type { ItemService, ViewService } from '../service';
import type { GizmoBridgeEvent, GizmoBridgeEventArgs, CommandBindingContext } from './gizmo-command-binder';
import { GizmoCommandBinder } from './gizmo-command-binder';
import { isTextItem, isRichTextItem } from '../item';
import { deepClone, isEqual } from '../../utils/common-utils';
import { TextUpdateContentCommand } from '../command/commands/text';

type PendingTextEdit = {
  itemId: string;
  oldContent: TextContentData;
  newContent: TextContentData;
}

/**
 * @internal
 * The service and event exports required by the Gizmo runtime at runtime.
 */
export type GizmoBootstrapContext = {
  readonly commandService: CommandService;
  readonly store: BaseStore;
  readonly itemService: ItemService;
  readonly viewService: ViewService;
  readonly editor2D: Editor2D;
  /** Bind the command to the current variant. @param binder Gizmo The command binder. */
  readonly registerCommandBindings: (binder: GizmoCommandBinder) => void;
  /**
   * Use overall scaling or layout dimensions to parse the elements.
   * @param itemId Element ID
   */
  readonly resolveResizeBehavior: (itemId: string) => ResizeSelectionBehavior;
  /** Switch to the default moving state. */
  readonly enterMoveState: () => void;
  /** Edit the current text by editing the host entry. */
  readonly beginCreatedTextEditing: () => void;
  readonly notifyItemCreated: CommandBindingContext['notifyItemCreated'];
  /** Edit the current selected path through the host entry point. */
  readonly beginPenEditing: () => void;
  /**
   * Forward Gizmo events to the Artis event system.
   * @param event Event name.
   * @param args The tuple of event parameters.
   */
  emitGizmoEvent<K extends GizmoBridgeEvent> (event: K, ...args: GizmoBridgeEventArgs<K>): void;
}

/**
 * @internal
 * Assemble and manage Artis Gizmo runtime dependencies.
 */
export class GizmoBootstrap {
  private assembled = false;
  private binder?: GizmoCommandBinder;
  /** Subscribe to and unsubscribe from the action for the horizontal translation behavior. */
  private viewportNavigationOff?: () => void;
  /** Unbind the configuration synchronization function of the Gizmo viewport. */
  private viewServiceOff?: () => void;
  /** History of pending canvas text edits. */
  private pendingTextEdit?: PendingTextEdit;
  private textEditArea?: HTMLTextAreaElement;
  /** Unbind the function that forwards Editor2D events outside of the Command. */
  private eventOffs: (() => void)[] = [];
  private readonly finishTextEditOnBlur = (): void => {
    this.finishTextEdit();
  };

  /**
   * Create a Gizmo subsystem assemblyer.
   * @param ctx Command, view, interaction, and gestures depend.
   */
  constructor (private readonly ctx: GizmoBootstrapContext) { }

  /**
   * Assemble the Gizmo subsystem and trigger the instantiation of a Gizmo instance.
   *
   * Idempotent: return immediately on subsequent calls; the caller must refresh InteractionService data first.
   */
  assemble (): void {
    if (this.assembled) {
      return;
    }
    try {
      // 1. Establish a unified command bridge for Actions.
      this.binder = new GizmoCommandBinder(
        this.ctx.editor2D,
        () => this.createCommandBindingContext(),
      );
      this.ctx.registerCommandBindings(this.binder);
      this.eventOffs.push(this.ctx.editor2D.on('shapeinput', () => this.ctx.beginPenEditing()));
      const { store, editor2D, commandService } = this.ctx;
      const hydrateRuler = () => {
        const { guides, origin } = store.ruler;

        editor2D.getRulerManager().hydrate(guides);
        editor2D.getConfigManager().set(rulerConfig, { origin });
      };

      this.eventOffs.push(store.onRulerChange(hydrateRuler));
      this.eventOffs.push(editor2D.on('actioncommit', event => {
        if (event.source.type !== 'ruler' || event.canceled === true) { return; }
        const { origin } = editor2D.getConfigManager().get(rulerConfig);

        commandService.execute('ruler.update', { data: { guides: (event as RulerActionEvent).guides, origin } });
      }));
      hydrateRuler();
      const forwardTextInput = (event: GizmoTextInputEvent | GizmoRichTextInputEvent): void => {
        const richText = 'markup' in event;
        const text = richText ? event.markup : event.text;
        const itemId = this.ctx.itemService.toElementId(event.itemId);
        const item = this.ctx.itemService.getArtisItem(itemId);
        const textItem = richText ? (isRichTextItem(item) ? item : undefined) : (isTextItem(item) ? item : undefined);

        if (richText && (!textItem || textItem.property.text === text)) {
          return;
        }
        let propertyKeys: string[] = [];

        if (textItem) {
          if (this.pendingTextEdit && this.pendingTextEdit.itemId !== itemId) {
            this.finishTextEdit();
          }
          const oldProperty = deepClone(textItem.property) as unknown as Record<string, unknown>;
          const { text: oldText, width, height } = textItem.property;

          if (!this.pendingTextEdit && oldText !== text) {
            const oldContent = { text: oldText, width, height };

            this.pendingTextEdit = { itemId, oldContent, newContent: oldContent };
          }
          textItem.property.text = text;
          this.ctx.itemService.syncItemTransform(itemId);

          if (this.pendingTextEdit?.itemId === itemId) {
            const { text, width, height } = textItem.property;

            this.pendingTextEdit.newContent = { text, width, height };
            const textArea = editor2D.getGizmoManager().get(richText ? 'rich-text' : 'text')?.textAreaElement;

            if (textArea && this.textEditArea !== textArea) {
              this.textEditArea?.removeEventListener('blur', this.finishTextEditOnBlur);
              this.textEditArea = textArea;
              textArea.addEventListener('blur', this.finishTextEditOnBlur);
            } else if (!textArea) {
              this.finishTextEdit();
            }
          }
          const property = textItem.property as unknown as Record<string, unknown>;

          propertyKeys = [...new Set([...Object.keys(oldProperty), ...Object.keys(property)])]
            .filter(key => !isEqual(oldProperty[key], property[key]));
        }

        this.ctx.emitGizmoEvent('text.input', {
          itemId,
          text,
          // The `TextComponent` may use runtime font aliases and return the font name from the `Store` instead of prioritizing the event.
          fontFamily: textItem?.property.fontFamily ?? ('fontFamily' in event ? event.fontFamily : ''),
        });

        if (propertyKeys.length > 0) {
          this.ctx.emitGizmoEvent('item.propertychange', { id: itemId, propertyKeys });
          this.ctx.emitGizmoEvent('scene.datachange', { items: [...store.items], ruler: store.ruler });
        }
      };
      /**
     * Forward the video playback event to the element ID.
     * @param event Gizmo video playback event.
     */
      const videoplay = (event: GizmoVideoPlayEvent): void => {
        this.ctx.emitGizmoEvent('video.play', {
          id: this.ctx.itemService.toElementId(event.id),
          time: event.time,
        });
      };
      /**
     * Convert sprite-text click information to item IDs before forwarding it.
     * @param event Gizmo sprite-text click event.
     */
      const spritetextclick = (event: GizmoSpriteTextClickEvent): void => {
        this.ctx.emitGizmoEvent('spritetext.click', event.info
          ? { ...event.info, id: this.ctx.itemService.toElementId(event.info.id) }
          : undefined);
      };
      /**
     * Forward the dragstart event.
     * @param event Gizmo event handling.
     */
      const actionstart = (event: GizmoActionEvent): void => {
        this.ctx.emitGizmoEvent('item.dragstart', event.source.type);
      };
      /**
     * Forward drag and drop update events.
     * @param event Gizmo event handling.
     */
      const actionupdate = (event: GizmoActionEvent): void => {
        this.ctx.emitGizmoEvent('item.drag', event.source.type);
      };
      /**
     * Forward drag and drop submission events.
     * @param event Gizmo event handling.
     */
      const actioncommit = (event: GizmoActionEvent): void => {
        if (event.source.type === 'resize-selection' || event.source.type === 'corner-rotation') {
          this.ctx.itemService.syncSelectedItemsTransform();
        }
        this.ctx.emitGizmoEvent('item.dragend', event.source.type);
      };
      const editmodechange = (): void => {
        const mode = this.ctx.editor2D.getActiveEditMode();

        if (this.pendingTextEdit && (!(mode instanceof TextEditMode || mode instanceof RichTextEditMode)
          || this.ctx.itemService.toElementId(mode.editingItem?.getInstanceId() ?? '') !== this.pendingTextEdit.itemId)) {
          this.finishTextEdit();
        }
      };
      const loadingManager = this.ctx.editor2D.getLoadingManager();
      const viewportNavigation = this.ctx.editor2D.getViewportNavigation();
      /**
     * Convert the load item ID and forward non-empty changes.
     * @param event Load manager change.
     */
      const loadingchange = (event: LoadingManagerChange): void => {
        if (event.addedIds.length === 0 && event.removedIds.length === 0) {
          return;
        }
        this.ctx.emitGizmoEvent(
          'loading.change',
          event.ids.map(id => this.ctx.itemService.toElementId(id)),
        );
      };
      /**
     * Remove runtime elements from the selection that have been uninstalled.
     * @param ids The ID of the removed runtime element.
     */
      const loadingremoveselecteditems = (ids: string[]): void => {
        this.ctx.editor2D.getSelection().removeSelectedItems(ids);
      };

      // 2. Subscribe and log the unbinding function of the Gizmo and the loading manager events.
      this.ctx.editor2D.on('editmodechange', editmodechange);
      this.eventOffs.push(() => this.ctx.editor2D.off('editmodechange', editmodechange));
      this.eventOffs.push(editor2D.on('richtextinput', forwardTextInput));
      this.eventOffs.push(editor2D.on('textinput', forwardTextInput));
      this.ctx.editor2D.on('videoplay', videoplay);
      this.eventOffs.push(() => {
        this.ctx.editor2D.off('videoplay', videoplay);
      });
      this.ctx.editor2D.on('spritetextclick', spritetextclick);
      this.eventOffs.push(() => {
        this.ctx.editor2D.off('spritetextclick', spritetextclick);
      });
      this.ctx.editor2D.on('actionstart', actionstart);
      this.eventOffs.push(() => {
        this.ctx.editor2D.off('actionstart', actionstart);
      });
      this.ctx.editor2D.on('actionupdate', actionupdate);
      this.eventOffs.push(() => {
        this.ctx.editor2D.off('actionupdate', actionupdate);
      });
      this.ctx.editor2D.on('actioncommit', actioncommit);
      this.eventOffs.push(() => {
        this.ctx.editor2D.off('actioncommit', actioncommit);
      });
      this.eventOffs.push(loadingManager.on('change', loadingchange));
      this.eventOffs.push(loadingManager.on('removeselecteditems', loadingremoveselecteditems));

      /** Synchronize the current view ratio and zoom boundary with the Gizmo. */
      const syncViewportPreferences = (): void => {
        this.ctx.editor2D.getConfigManager().set(resizeSelectionConfig, {
          pixelRatio: this.ctx.viewService.pixelRatio,
          contentRatio: this.ctx.viewService.contentRatio,
          resolveResizeBehavior: this.ctx.resolveResizeBehavior,
        });
        const range = this.ctx.viewService.viewportRange;
        const viewportNavigationWithRange = viewportNavigation as typeof viewportNavigation & {
          setViewportRange?: (range: {
            minScale?: number;
            maxScale?: number;
            minTranslation?: Vector2;
            maxTranslation?: Vector2;
            translationBounds?: Box2;
          }) => void;
        };

        if (typeof viewportNavigationWithRange.setViewportRange === 'function') {
          viewportNavigationWithRange.setViewportRange({
            translationBounds: range.translationBounds
              ? new Box2(
                new Vector2(...range.translationBounds.min).divide(this.ctx.viewService.contentRatio),
                new Vector2(...range.translationBounds.max).divide(this.ctx.viewService.contentRatio),
              )
              : undefined,
            minScale: (range.minScale ?? this.ctx.viewService.minZoom) * this.ctx.viewService.contentRatio,
            maxScale: (range.maxScale ?? this.ctx.viewService.maxZoom) * this.ctx.viewService.contentRatio,
            minTranslation: range.minTranslation
              ? new Vector2(range.minTranslation[0], range.minTranslation[1])
              : undefined,
            maxTranslation: range.maxTranslation
              ? new Vector2(range.maxTranslation[0], range.maxTranslation[1])
              : undefined,
          });
        } else {
          viewportNavigation.setScaleRange(
            this.ctx.viewService.minZoom * this.ctx.viewService.contentRatio,
            this.ctx.viewService.maxZoom * this.ctx.viewService.contentRatio,
          );
        }
      };

      syncViewportPreferences();

      // 3. Complete all possible failure subscriptions before initializing the current State's tool graph.
      this.viewportNavigationOff = viewportNavigation.on(
        'change',
        param => {
          this.setViewParam(param);
        },
      );
      this.viewServiceOff = this.ctx.viewService.on('change', syncViewportPreferences);
      this.ctx.editor2D.init();
      this.assembled = true;
    } catch (error) {
      const cleanupErrors = this.releaseResources();

      if (cleanupErrors.length > 0) {
        throw new AggregateError(
          [error, ...cleanupErrors],
          '[GizmoBootstrap] Assembly failed and rollback was incomplete.',
          { cause: error },
        );
      }
      throw error;
    }
  }

  /**
   * Viewport navigation action is synchronous: write the scale/center/translation dispatched by Editor2D to the viewport.
   * @param param Gizmo's scaling, center point, and translation.
   */
  private setViewParam (param: { scale: number; center: Vector2; translation: Vector2 }): void {
    const resultZoom = param.scale / this.ctx.itemService.interactionService.viewportParam.contentRatio;

    this.ctx.viewService.applyGizmoViewport(resultZoom, param.translation);
  }

  /**
   * Create a Command binding context (for use by the GizmoCommandBinder binding factory).
   *
   * Pass core services directly through the assembly context; emit delegates to the assembly callback to publish Artis events.
   *
   * @returns The current context assembly produces a Command binding context object.
   */
  private createCommandBindingContext (): CommandBindingContext {
    return {
      editor2D: this.ctx.editor2D,
      interactionService: this.ctx.itemService.interactionService,
      commandService: this.ctx.commandService,
      store: this.ctx.store,
      itemService: this.ctx.itemService,
      resolveResizeBehavior: this.ctx.resolveResizeBehavior,
      notifyItemCreated: this.ctx.notifyItemCreated,
      /** Restore to the default moving state. */
      enterMoveState: () => {
        this.ctx.enterMoveState();
      },
      /** Enter the editing state of the newly created text element. */
      beginCreatedTextEditing: () => {
        this.ctx.beginCreatedTextEditing();
      },
      /**
       * Forward the Gizmo event to the Artis event system.
       * @param event Event name.
       * @param args The tuple of event parameters.
       */
      emit: <K extends GizmoBridgeEvent> (event: K, ...args: GizmoBridgeEventArgs<K>) => {
        this.ctx.emitGizmoEvent(event, ...args);
      },
    };
  }

  /**
   * Unsubscribe from Action and Event Forwarding for the Gizmo subsystem.
   * When not assembled, it is empty.
   */
  dispose (): void {
    const errors = this.releaseResources();

    if (errors.length === 1) {
      throw errors[0];
    }
    if (errors.length > 1) {
      throw new AggregateError(errors, '[GizmoBootstrap] Multiple resources failed to dispose.');
    }
  }

  /**
   * Release the resources held by this assembly and reset them to be reassembled again.
   * @returns Release process captures exceptions.
   */
  private releaseResources (): unknown[] {
    const errors: unknown[] = [];
    const viewportNavigationOff = this.viewportNavigationOff;
    const viewServiceOff = this.viewServiceOff;
    const eventOffs = this.eventOffs.splice(0).reverse();
    const binder = this.binder;

    this.viewportNavigationOff = undefined;
    this.viewServiceOff = undefined;
    this.binder = undefined;
    this.assembled = false;

    try {
      this.finishTextEdit();
    } catch (error) {
      errors.push(error);
    }

    const cleanups = [viewServiceOff, viewportNavigationOff, ...eventOffs];

    for (const cleanup of cleanups) {
      if (!cleanup) {
        continue;
      }
      try {
        cleanup();
      } catch (error) {
        errors.push(error);
      }
    }
    try {
      binder?.dispose();
    } catch (error) {
      errors.push(error);
    }

    return errors;
  }

  /** Merge the current text editing session into a single, revokable history. */
  private finishTextEdit (): void {
    const pending = this.pendingTextEdit;

    this.pendingTextEdit = undefined;
    this.textEditArea?.removeEventListener('blur', this.finishTextEditOnBlur);
    this.textEditArea = undefined;

    if (!pending || isEqual(pending.oldContent, pending.newContent)) {
      return;
    }
    this.ctx.commandService.record(new TextUpdateContentCommand({
      itemId: pending.itemId,
      oldContent: pending.oldContent,
      newContent: pending.newContent,
      itemService: this.ctx.itemService,
      store: this.ctx.store,
    }));
  }
}
