import { CommandResourceStage } from '../../types';
import { CommandFailureSlot } from '../../failure';
import type { Command, CommandFailureInfo } from '../../types';
import type { ItemService } from '../../../service';
import type { BaseStore } from '../../../store';
import { ArtisItemType } from '../../../item';
import type { spec } from '../../../../shared';

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type TextContentData = Partial<{
  text: string;
  fontSize: number;
  fontFamily: string;
  fontUrl: string;
  lineHeight: number;
  color: [number, number, number, number];
  fontWeight: spec.TextWeight;
  fontStyle: spec.FontStyle;
  textAlign: spec.TextAlignment;
  outlineColor: [number, number, number, number];
  outlineWidth: number;
  outlineEnabled: boolean;
  letterSpacing: number;
  width: number;
  height: number;
}>

/**
 * @internal
 * Built-in command parameters, snapshots, or implementations of enumerations are not exposed as root public API.
 */
export type TextUpdateContentCommandArgs = {
  itemId: string;
  newContent: TextContentData;
  oldContent?: TextContentData;
  itemService: ItemService;
  store: BaseStore;
}

/**
 * @internal
 * Undo command for modifying text content and styles.
 */
export class TextUpdateContentCommand implements Command {
  readonly id: string;
  readonly commandId = 'text.updateContent';
  completion: Promise<void> = Promise.resolve();

  private itemId: string;
  private newContent: TextContentData;
  private oldContent: TextContentData | undefined;
  private itemService: ItemService;
  private store: BaseStore;
  /** Details of the last unsuccessful attempt to apply text or font. */
  private readonly failureSlot = new CommandFailureSlot();

  /**
   * Initialize text content or style modification command.
   * @param args Command parameters: itemId, new content, itemService, and store
   */
  constructor (args: TextUpdateContentCommandArgs) {
    this.id = `text.updateContent_${Date.now()}`;
    this.itemId = args.itemId;
    this.newContent = args.newContent;
    this.oldContent = args.oldContent;
    this.itemService = args.itemService;
    this.store = args.store;
  }

  /**
   * Apply new text content or style. On the first execution, capture the old value from the store based on the new content field.
   */
  execute (): void {
    const item = this.store.items.find(i => i.id === this.itemId);

    if (!item) {
      return;
    }
    if (!this.oldContent) {
      const prop = item.property as Record<string, unknown>;

      this.oldContent = {};
      const keys = new Set(Object.keys(this.newContent));

      if (keys.has('fontFamily')) {
        keys.add('fontUrl');
      }
      for (const key of keys) {
        (this.oldContent as Record<string, unknown>)[key] = prop[key];
      }
    }
    this.completion = this.applyContent(this.newContent);
  }

  /** Revert the modification to restore the old text content or style (skip if no old value is available). */
  undo (): void {
    if (this.oldContent) {
      this.completion = this.applyContent(this.oldContent);
    }
  }

  /** Re-do the modification, re-apply the new text content/style. */
  redo (): void {
    this.completion = this.applyContent(this.newContent);
  }

  /** The latest failure details for text/ font resource application; details are independent of the completion status of the settlement. */
  get failure (): CommandFailureInfo | undefined {
    return this.failureSlot.failure;
  }

  /** Details of the failure during the last text/font resource application stage. */
  get failures (): readonly CommandFailureInfo[] {
    return this.failureSlot.failures;
  }

  /**
   * Restore the explicit record dimensions after applying text data. Setting the text will cause the height to be recalculated, so the dimensions should be restored afterward.
   * @param content The text data to be applied
   */
  private applyContent (content: TextContentData): Promise<void> {
    const context = content.fontUrl !== undefined
      ? { stage: CommandResourceStage.REPLACE, itemId: this.itemId, resourceUrl: content.fontUrl }
      : { itemId: this.itemId };

    return this.failureSlot.run(this.itemService, () => {
      if (this.store.items.find(item => item.id === this.itemId)?.type === ArtisItemType.RICH_TEXT) {
        return this.itemService.updateRichTextContent(this.itemId, content);
      }
      const completion = this.itemService.updateTextContent(this.itemId, content);
      const { width, height } = content;

      return width === undefined && height === undefined
        ? completion
        : completion.then(() => this.itemService.updateTextContent(this.itemId, { width, height }));
    }, context);
  }
}
