import { normalizeSpriteFrameAnimation } from '../../../item/sprite-item';
import { assertRichTextLayout } from '../../../item/rich-text-item';
import { syncItemVisibilityToPlayer } from '../../../item/item-visibility';
import { CommandResourceStage } from '../../types';
import { CommandFailureSlot, trackCommandWrites } from '../../failure';
import type { Command, CommandFailureInfo } from '../../types';
import type { BaseStore } from '../../../store';
import type { ItemService } from '../../../service';
import type { LoadingTips, GeneratorType, ItemPropertyPatch, RichTextItemProperty } from '../../../types';
import { FrameLayoutMode } from '../../../../shared';
import { ArtisItemType, isGeometryItem, GEOMETRY_KEYS } from '../../../item';
import { BaseItemPropertyKey } from '../../../types';
import { isEqual } from '../../../../utils/common-utils';

/**
 * Update the public attribute of a single element.
 */
export type ItemUpdatePropertyCommandInput = {
  /** Target element business ID. */
  itemId: string;
  /** Update the attribute patch. */
  property: ItemPropertyPatch;
}

/**
 * @internal
 * Update command parameters and runtime dependencies.
 */
export type ItemUpdatePropertyCommandArgs = ItemUpdatePropertyCommandInput & {
  /** The factory can have custom properties; fields known to be public patches follow the value type. */
  property: Record<string, unknown>;
  store: BaseStore;
  itemService: ItemService;
}

/** Transform property list. */
const TRANSFORM_PROPERTIES = ['position', 'rotation', 'scale'] as const;
const RICH_TEXT_PROPERTIES = new Set<string>([
  'text', 'fontFamily', 'fontUrl', 'fontSize', 'fontWeight', 'fontStyle', 'color',
  'textAlign', 'textVerticalAlign', 'textOverflow', 'lineHeight', 'letterSpacing',
  'width', 'height', 'autoResize', 'wrapEnabled', 'useLegacyRichText',
  'underline', 'underlineStyle',
] satisfies (keyof RichTextItemProperty)[]);
const SIZE_PROPERTIES = ['width', 'height'] as const;

/**
 * The list of text style properties (fontFamily is handled separately to update fontUrl simultaneously, so it is not included in this column).
 */
const TEXT_PROPERTIES = [
  'text', 'fontSize', 'width', 'height',
  'fontWeight', 'fontStyle', 'textAlign',
  'lineHeight', 'letterSpacing',
  'color', 'outlineColor', 'outlineWidth', 'outlineEnabled',
] as const;

/**
 * Video playback control properties, synchronized to VideoComponent through updateVideoContent and written to property.
 */
const VIDEO_PLAYBACK_PROPERTIES = ['muted', 'transparent', 'playbackRate', 'volume'] as const;

/** Base properties on the item itself; when names overlap with item.property, write the item-level property first. */
const BASE_ITEM_PROPERTY_KEYS = new Set<string>(Object.values(BaseItemPropertyKey));

/**
 * Normalize the fontFamily argument to { fontFamily, fontUrl? }.
 * @param value The original input parameter (string or object)
 * @returns Normalize the result; return undefined if not recognized.
 */
function normalizeFontFamily (value: unknown): { fontFamily: string; fontUrl?: string } | undefined {
  if (typeof value === 'string') {
    return { fontFamily: value };
  }
  if (value != null && typeof value === 'object') {
    const v = value as { fontFamily?: unknown; fontUrl?: unknown };

    if (typeof v.fontFamily === 'string') {
      return v.fontUrl !== undefined && v.fontUrl !== null
        ? { fontFamily: v.fontFamily, fontUrl: String(v.fontUrl) }
        : { fontFamily: v.fontFamily };
    }
  }

  return undefined;
}

/**
 * Normalize the layoutMode parameter to 'auto' | 'free', as expected by the `updateFrameLayoutMode` method.
 * The value of the FrameLayoutMode enum member is 'auto'/'free'.
 * @param value Original input parameter
 * @returns 'auto' | 'free'；returns undefined on failure
 */
function normalizeLayoutMode (value: unknown): 'auto' | 'free' | undefined {
  if (value === 'auto' || value === FrameLayoutMode.AUTO) {
    return 'auto';
  }
  if (value === 'free' || value === FrameLayoutMode.FREE) {
    return 'free';
  }

  return undefined;
}

/**
 * Modify the property of a single element and synchronize Player's revocable command.
 */
export class ItemUpdatePropertyCommand implements Command {
  readonly id: string;
  readonly commandId = 'item.updateProperty';
  readonly syncSource = 'store';
  readonly isHistorical: boolean;
  completion: Promise<void> = Promise.resolve();
  readonly deferHistoryUntilCompletion: boolean;

  private itemId: string;
  private newValues: Record<string, unknown>;
  private oldValues: Record<string, unknown> | undefined;
  private store: BaseStore;
  private itemService: ItemService;
  /** Details of the failure in applying the latest attribute. */
  private readonly failureSlot = new CommandFailureSlot();

  /**
   * Construct attribute update command.
   * @param args Include the target element ID, attribute collection, Store, and ItemService.
   * @internal
   */
  constructor (args: ItemUpdatePropertyCommandArgs) {
    this.id = `item.updateProperty_${Date.now()}`;
    this.itemId = args.itemId;
    this.newValues = { ...args.property };
    this.deferHistoryUntilCompletion = Object.hasOwn(this.newValues, 'colorAdjustment') || Object.hasOwn(this.newValues, 'frameAnimation');
    this.isHistorical = Object.keys(this.newValues).length > 0;
    this.store = args.store;
    this.itemService = args.itemService;
  }

  /** Set the new attribute value and synchronize it to Player. */
  execute (): void {
    const item = this.store.items.find(i => i.id === this.itemId);

    if (!item) {
      return;
    }

    this.oldValues ??= Object.fromEntries(
      Object.keys(this.newValues).map(key => [key, this.getPropertyValue(key)]),
    );
    if (item.type === ArtisItemType.RICH_TEXT && Object.hasOwn(this.newValues, 'autoResize')) {
      this.oldValues.width ??= item.property.width;
      this.oldValues.height ??= item.property.height;
    }
    this.completion = this.applyValues(this.newValues);
  }

  /** Revert: Restore all old attribute values and synchronize them to Player. */
  undo (): void {
    if (this.oldValues) {
      this.completion = this.applyValues(this.oldValues, true);
    }
  }

  /** Reapply all new attribute values and synchronize them to Player. */
  redo (): void {
    this.completion = this.applyValues(this.newValues);
  }

  /** The resource failure in the last attribute application is settled according to the original Promise. */
  get failure (): CommandFailureInfo | undefined {
    return this.failureSlot.failure;
  }

  /** Failed details for all resources applied in the last attribute application. */
  get failures (): readonly CommandFailureInfo[] {
    return this.failureSlot.failures;
  }

  /**
   * Continuous modifications to the same element with the same attribute collection can be combined.
   * @param other The following Command instance.
   * @returns returns true on success, otherwise false
   */
  merge (other: Command): boolean {
    if (!(other instanceof ItemUpdatePropertyCommand)) {
      return false;
    }
    if (other.itemId !== this.itemId || !this.hasSamePropertyKeys(other)) {
      return false;
    }
    this.newValues = { ...other.newValues };
    this.completion = other.completion;
    // Merge happens before the candidate execution, and the failure of the candidate will occur on the candidate instance.
    // link to the failed slot of the candidate, so that the host can read the merged completion after the pending command is awaited.
    this.failureSlot.link(other.failureSlot);

    return true;
  }

  /**
   * Check if two commands modify the same attribute set.
   * @param other The command to update the comparison attribute.
   * @returns Returns true if the attribute key sets are identical.
   */
  private hasSamePropertyKeys (other: ItemUpdatePropertyCommand): boolean {
    const keys = Object.keys(this.newValues);
    const otherKeys = Object.keys(other.newValues);

    return keys.length === otherKeys.length && keys.every(key => Object.hasOwn(other.newValues, key));
  }

  /**
   * Get the current value of the target property.
   * fontFamily returns { fontFamily, fontUrl } to restore the name and URL when unsetting.
   * @param propertyKey Property key
   * @returns Return `undefined` if the attribute value is not present.
   */
  private getPropertyValue (propertyKey: string): unknown {
    const item = this.store.items.find(i => i.id === this.itemId);

    if (!item) {
      return undefined;
    }

    if (BASE_ITEM_PROPERTY_KEYS.has(propertyKey)) {
      return (item as unknown as Record<string, unknown>)[propertyKey];
    }

    switch (propertyKey) {
      case 'position':
        return [...item.property.position];
      case 'rotation':
        return item.property.rotation?.[2] ?? 0;
      case 'scale':
        return [...item.property.scale];
      case 'width':
        return item.property.width;
      case 'height':
        return item.property.height;
      case 'fontFamily': {
        // Snapshots of name and address pairs, synchronized for undo/redo operations.
        const prop = item.property as { fontFamily?: string; fontUrl?: string };

        return { fontFamily: prop.fontFamily, fontUrl: prop.fontUrl };
      }
      default:
        return (item.property as Record<string, unknown>)[propertyKey];
    }
  }

  /**
   * Apply one or more properties in the order of input.
   * @param values Create an object mapping from the attribute key to the target value.
   * @param reverse Whether to apply in reverse order, undoing side effects backward during undo
   */
  private applyValues (values: Record<string, unknown>, reverse = false): Promise<void> {
    const entries = Object.entries(values);

    if (reverse) {
      entries.reverse();
    }
    const resourceUrl = typeof values.image === 'string'
      ? values.image
      : typeof values.video === 'string'
        ? values.video
        : typeof values.effects === 'string'
          ? values.effects
          : typeof values.fontUrl === 'string' ? values.fontUrl : undefined;
    const RESOURCE_PROPERTY_KEYS = ['image', 'video', 'effects', 'fontUrl', 'fontFamily', 'colorAdjustment'] as const;
    const hasResourceUpdate = RESOURCE_PROPERTY_KEYS
      .some(key => Object.hasOwn(values, key));

    const context = hasResourceUpdate
      ? { stage: CommandResourceStage.REPLACE, itemId: this.itemId, resourceUrl }
      : { itemId: this.itemId };

    return this.failureSlot.run(this.itemService, () => {
      const completions: Promise<void>[] = [];
      const item = this.store.items.find(candidate => candidate.id === this.itemId);
      const hasFrameAnimation = Object.hasOwn(values, 'frameAnimation');
      const frameAnimation = hasFrameAnimation ? normalizeSpriteFrameAnimation(values.frameAnimation) : undefined;

      if (hasFrameAnimation && item?.type !== ArtisItemType.SPRITE) {
        throw new Error('Frame animation requires a Sprite layer.');
      }
      if (item?.type === ArtisItemType.RICH_TEXT) {
        assertRichTextLayout({ ...item.property, ...values });
      }
      const geometry: Record<string, unknown> = {};
      const richText: Partial<RichTextItemProperty> | undefined = item?.type === ArtisItemType.RICH_TEXT ? {} : undefined;

      for (const [propertyKey, value] of entries) {
        if (propertyKey === 'frameAnimation') {
          this.itemService.updateSpriteFrameAnimation(this.itemId, frameAnimation);

          continue;
        }
        if (richText && RICH_TEXT_PROPERTIES.has(propertyKey)) {
          if (propertyKey === 'fontFamily') {
            const font = normalizeFontFamily(value);

            if (font) {
              Object.assign(richText, { fontFamily: font.fontFamily, fontUrl: font.fontUrl });
            }
          } else {
            Object.assign(richText, { [propertyKey]: value });
          }

          continue;
        }
        if (isGeometryItem(item) && ([...GEOMETRY_KEYS, 'position', 'rotation', 'scale', 'width', 'height'] as readonly string[]).includes(propertyKey)) {
          geometry[propertyKey] = propertyKey === 'rotation' && Array.isArray(value) ? value[2] : value;

          continue;
        }
        const completion = this.applyValue(propertyKey, value);

        if (completion) {
          completions.push(completion);
        }
      }
      // Explicit path and dimensions are submitted in one go; the undo operation follows the same sequence.
      if (Object.keys(geometry).length > 0) {
        this.itemService.updateItemTransform(this.itemId, geometry);
      }

      if (richText && Object.keys(richText).length > 0) {
        completions.push(this.itemService.updateRichTextContent(this.itemId, richText));
      }

      return trackCommandWrites(Promise.all(completions).then(() => undefined), completions);
    }, context);
  }

  /**
   * Synchronize the data model and Player components according to property type.
   * @param propertyKey Property key
   * @param value Set the attribute value.
   */
  private applyValue (propertyKey: string, value: unknown): Promise<void> | undefined {
    const item = this.store.items.find(i => i.id === this.itemId);

    if (!item) {
      return;
    }

    const key = propertyKey;

    if (key === 'loadingTips') {
      this.itemService.updateItemLoadingTips(this.itemId, value as LoadingTips | undefined);

      return;
    }

    // See the visibility of ArtisItem.visible in the Player's runtime visibility and record attribute changes.
    // must branch before the generic base properties, otherwise `visible` will bypass `Player` synchronization.
    if (key === 'visible' && typeof value === 'boolean') {
      if (item.visible !== value) {
        item.visible = value;
        syncItemVisibilityToPlayer(item, this.itemService.findPlayerItemById(this.itemId));
        this.itemService.recordItemPropertyMutation(this.itemId, ['visible']);
      }

      return;
    }

    // Base properties are stored in the ArtisItem instance (name/duration/visible, etc.) before property fields with the same name.
    if (BASE_ITEM_PROPERTY_KEYS.has(key)) {
      const baseItem = item as unknown as Record<string, unknown>;

      if (!isEqual(baseItem[key], value)) {
        baseItem[key] = value;
        if (key === 'name' && typeof value === 'string') {
          // Read the canvas gizmo label to match the Player element name and synchronize with the Store.
          const playerItem = this.itemService.findPlayerItemById(this.itemId);

          if (playerItem) {
            playerItem.name = value;
          }
        }
        this.itemService.recordItemPropertyMutation(this.itemId, [key]);
      }

      return;
    }

    // The `transform` property is synchronized to the Player's VFXItem through the `ItemService.updateItemTransform`.
    if ((TRANSFORM_PROPERTIES as readonly string[]).includes(key)) {
      const transformPatch: Record<string, unknown> = {};

      transformPatch[key] = value;
      this.itemService.updateItemTransform(this.itemId, transformPatch);

      return;
    }

    if ((SIZE_PROPERTIES as readonly string[]).includes(key) && item.type !== ArtisItemType.TEXT) {
      const transformPatch: Record<string, unknown> = {};

      transformPatch[key] = value;
      this.itemService.updateItemTransform(this.itemId, transformPatch);

      return;
    }

    // Text fontFamily: update the name (synchronize TextComponent) and fontUrl (write property) together.
    if (key === 'fontFamily') {
      const normalized = normalizeFontFamily(value);

      if (!normalized) {
        return;
      }

      return this.itemService.updateTextContent(this.itemId, { fontFamily: normalized.fontFamily, fontUrl: normalized.fontUrl });
    }

    // The text style attribute is synchronized to the Player's TextComponent via the ItemService.updateTextContent method.
    if ((TEXT_PROPERTIES as readonly string[]).includes(key)) {
      const textPatch: Record<string, unknown> = {};

      textPatch[key] = value;

      return this.itemService.updateTextContent(this.itemId, textPatch);
    }

    // Image resources: synchronize Player SpriteComponent through ItemService.updateSpriteImage.
    if (key === 'image' && typeof value === 'string') {
      return this.itemService.updateSpriteImage(this.itemId, value);
    }

    // Only properties are submitted after the resource processing succeeds. On failure, the resource service rolls back and throws an error.
    if (key === 'colorAdjustment' && value != null && typeof value === 'object') {
      return this.itemService.updateSpriteColorAdjustment(this.itemId, value);
    }

    // Video resource: Update video content to Player VideoComponent through ItemService.updateVideoContent.
    if (key === 'video' && typeof value === 'string') {
      return this.itemService.updateVideoContent(this.itemId, { videoUrl: value });
    }

    // Video playback control: muted/transparent/playbackRate/volume → updateVideoContent
    if ((VIDEO_PLAYBACK_PROPERTIES as readonly string[]).includes(key)) {
      return this.itemService.updateVideoContent(this.itemId, { [key]: value });
    }

    // The error message is synchronized through the service layer, reverting to the default message when undefined is used.
    if (key === 'errorText' && (typeof value === 'string' || value === undefined)) {
      this.itemService.setItemErrorText(this.itemId, value);

      return;
    }

    // Replace the effect source by calling ItemService.updateEffectsSource.
    if (key === 'effects' && typeof value === 'string') {
      return this.itemService.updateEffectsSource(this.itemId, value);
    }

    // Switch the drawing board layout mode using `updateFrameLayoutMode` (triggering side effects such as automatic layout and background color).
    // Note: The undo of item.updateProperty only restores the mode itself, not the rearrangement that occurred during the auto→free transition.
    // The position of the child element relative to the frame size; use the `frame.layoutMode` command (with snapshot restoration) to ensure complete undoability.
    if (key === 'layoutMode') {
      const mode = normalizeLayoutMode(value);

      if (mode) {
        this.itemService.updateFrameLayoutMode(this.itemId, mode);
      }

      return;
    }

    // Generator type: After updateGeneratorType
    if (key === 'generatorType') {
      this.itemService.updateGeneratorType(this.itemId, value as GeneratorType);

      return;
    }

    // Other general properties: Write directly to ArtisItem.property
    if (this.itemService.updateCustomItem(this.itemId, { [key]: value })) { return; }

    const property = item.property as Record<string, unknown>;

    if (!isEqual(property[key], value)) {
      property[key] = value;
      this.itemService.recordItemPropertyMutation(this.itemId, [key]);
    }
  }
}
