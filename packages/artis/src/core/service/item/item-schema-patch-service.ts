import type { CommandMutationSink } from '../../command/types';
import { normalizeResourceError } from '../../asset/resource-error';
import { ArtisItemType, geometryPatch } from '../../item';
import type { ArtisItem } from '../../item';
import { assertRichTextLayout } from '../../item/rich-text-item';
import { normalizeSpriteFrameAnimation } from '../../item/sprite-item';
import type { ItemSchema } from '../../types';
import { ItemQueryService } from './item-query-service';
import type { ItemSchemaPatchServiceOptions, ItemTransformPatch, ItemOperationFailureSink } from './types';
/**
 * @internal
 * Query the persisted Schema and route the Schema patch route to the runtime author.
 */
export class ItemSchemaPatchService {
  private readonly query: ItemQueryService;
  private readonly options: ItemSchemaPatchServiceOptions;

  /**
   * Create a Schema patch collaborator.
   * @param options Write to port
   */
  constructor (options: ItemSchemaPatchServiceOptions) {
    this.options = options;
    this.query = new ItemQueryService(options.store);
  }

  /**
   * Batch update existing elements using the Schema.
   * @param schema A single or multiple Schema
   * @param mutationSink The export of the async attribute event for the current command.
   */
  async changeItemPropertyBySchema (schema: ItemSchema | ItemSchema[], mutationSink?: CommandMutationSink): Promise<string[]> {
    const failureSink = this.options.captureFailureSink?.();
    const schemas = Array.isArray(schema) ? schema : [schema];
    const targets = schemas.flatMap(info => {
      const id = info.id;
      const item = id == null || id === '' ? undefined : this.query.getArtisItem(id);

      return item ? [{ info, item }] : [];
    });
    const updatedIds: string[] = [];

    for (const { info, item } of targets) {
      const id = item.id;

      if (this.query.getArtisItem(id) !== item) {
        continue;
      }
      try {
        await this.applySchemaProperty(item, info, failureSink, mutationSink);
        updatedIds.push(id);
      } catch (error) {
        failureSink?.({ error: normalizeResourceError(error), reason: error, itemId: id });
        throw error;
      }
    }

    return updatedIds;
  }

  /**
   * Split a single Schema property into a domain-specific submission.
   * @param item Batch starts capturing elements.
   * @param info Input Schema
   * @param failureSink Batch startup failure export handling
   * @param mutationSink The export of the async attribute event for the current command.
   */
  private async applySchemaProperty (item: ArtisItem, info: ItemSchema, failureSink?: ItemOperationFailureSink, mutationSink?: CommandMutationSink): Promise<void> {
    const run = <T>(action: () => T): T => this.options.withSchemaContext ? this.options.withSchemaContext(failureSink, mutationSink, action) : action();
    const property = info.property as Record<string, unknown>;
    const id = item.id;
    const updateFrameAnimation = info.type === ArtisItemType.SPRITE && Object.hasOwn(property, 'frameAnimation');
    const frameAnimation = updateFrameAnimation ? normalizeSpriteFrameAnimation(property.frameAnimation) : undefined;

    if (info.type === ArtisItemType.RICH_TEXT && item?.type === ArtisItemType.RICH_TEXT) {
      assertRichTextLayout({ ...item.property, ...info.property });
    }

    if (Object.hasOwn(property, 'loadingTips')) {
      run(() => this.options.updateItemLoadingTips(id, info.property.loadingTips));
    }

    if (Object.hasOwn(property, 'errorText') && (typeof property.errorText === 'string' || property.errorText === undefined)) {
      this.options.setItemErrorText?.(id, property.errorText);
    }

    const transform: ItemTransformPatch = {};

    if (Array.isArray(property.position)) {
      transform.position = property.position as [number, number];
    }
    if (typeof property.rotation === 'number') {
      transform.rotation = property.rotation;
    } else if (Array.isArray(property.rotation)) {
      transform.rotation = (property.rotation as number[])[2];
    }
    if (Array.isArray(property.scale)) {
      transform.scale = property.scale as [number, number];
    }
    if (info.type === ArtisItemType.RICH_TEXT && item?.type === ArtisItemType.RICH_TEXT) {
      const { position: _position, rotation: _rotation, scale: _scale, loadingTips: _loading, errorText: _error, ...content } = info.property;

      if (Object.keys(transform).length > 0) {
        this.options.updateItemTransform(id, transform, mutationSink);
      }
      await run(() => this.options.updateRichTextContent(id, content, mutationSink));

      return;
    }
    if (typeof property.width === 'number' && item?.type !== ArtisItemType.TEXT) {
      transform.width = property.width;
    }
    if (typeof property.height === 'number' && item?.type !== ArtisItemType.TEXT) {
      transform.height = property.height;
    }
    if (info.type === ArtisItemType.SHAPE || info.type === ArtisItemType.PEN) {
      Object.assign(transform, geometryPatch(info.property));
    }
    if (Object.keys(transform).length > 0) {
      this.options.updateItemTransform(id, transform, mutationSink);
    }

    run(() => this.options.updateCustomItem?.(id, property));

    const { image, video, colorAdjustment } = property;

    if (info.type === ArtisItemType.SPRITE && typeof image === 'string') {
      if (colorAdjustment != null && typeof colorAdjustment === 'object') {
        await run(() => this.options.replaceSpriteSource(id, image, { colorAdjustment }));
      } else {
        await run(() => this.options.updateSpriteImage(id, image));
      }
    } else if (info.type === ArtisItemType.SPRITE && colorAdjustment != null && typeof colorAdjustment === 'object') {
      await run(() => this.options.updateSpriteColorAdjustment(id, colorAdjustment));
    }
    if (updateFrameAnimation) {
      // Items may be deleted or scenes switched during source changes. Update Component only if the original layer remains valid.
      if (this.query.getArtisItem(id) === item) {
        this.options.updateSpriteFrameAnimation(id, frameAnimation, mutationSink);
      }
    }
    if (info.type === ArtisItemType.VIDEO && typeof video === 'string') {
      await run(() => this.options.updateVideoSource(id, video));
    }
    if (info.type === ArtisItemType.TEXT) {
      const textContent: Record<string, unknown> = {};

      for (const key of ['text', 'fontSize', 'fontFamily', 'fontUrl', 'lineHeight', 'color', 'fontWeight', 'fontStyle', 'textAlign', 'outlineColor', 'outlineWidth', 'outlineEnabled', 'letterSpacing', 'width', 'height']) {
        if (property[key] !== undefined) {
          textContent[key] = property[key];
        }
      }
      if (Object.keys(textContent).length > 0) {
        await run(() => this.options.updateTextContent(id, textContent));
      }
    }
  }
}
