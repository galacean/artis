import { isGeometryItem, syncGeometry } from '../../item/geometry-projection';
import type { BaseStore } from '../../store';
import type { Renderer } from '../../renderer';
import { isTextItem, isGroupItem, isRichTextItem } from '../../item';
import { readRichTextLayout, RICH_TEXT_WORLD_UNIT } from '../../item/rich-text-item';
import type { InteractionService } from '../interaction';
import {
  spec,
  Vector2,
  Vector3,
  roundNumber,
  TextComponent,
  RichTextComponent,
  FrameComponent,
  getItemViewBox,
  decomposeItemTransform,
} from '../../../shared';
import type { Selection, VFXItem } from '../../../shared';

const POSITION_PRECISION = 4;

function ceilTextSize (size: number): number {
  const rounded = Number(size.toFixed(2));

  return rounded < size ? Number((rounded + 0.01).toFixed(2)) : rounded;
}

/** Injects the content shape of the Frame label into the SceneArtis scene mask. */
type SceneMaskContentOptions = { __isSceneMaskFrame?: boolean };
type SceneMaskContent = { options?: SceneMaskContentOptions | undefined };
/**
 * The runtime may be dealing with a scene mask node: the mask may be directly attached to the node.
 * It may be attached to the `getContent()` or `definition.content` configuration injected by the editor.
 */
type SceneMaskRuntimeItem = VFXItem & {
  __isSceneMaskFrame?: boolean;
  getContent?: () => SceneMaskContent | undefined;
};

/**
 * @internal
 * Synchronize Player item state back to the Artis data model.
 */
export class ItemSyncService {
  private store: BaseStore;
  private renderer: Renderer;
  private selection?: Selection;
  private interactionService: InteractionService;

  /** Look up Player items; injected to avoid circular dependencies. */
  private findPlayerItemById: (id: string) => VFXItem | undefined;
  /** vfxItemId → item ID translation for reverse synchronization, injected to avoid circular dependencies. Return undefined when unregistered; the caller falls back to the original value. */
  private elementIdOf: (vfxItemId: string) => string | undefined;

  /**
   * Inject dependencies and use Player element find callback.
   *
   * selection is only available after the GizmoManager is assembled, so it is not constructed with an argument.
   * Backfilled by {@link ItemService.setSelection} after assembly.
   * @param options Construct the options.
   */
  constructor (options: {
    store: BaseStore;
    renderer: Renderer;
    interactionService: InteractionService;
    findPlayerItemById: (id: string) => VFXItem | undefined;
    elementIdOf: (vfxItemId: string) => string | undefined;
  }) {
    this.store = options.store;
    this.renderer = options.renderer;
    this.interactionService = options.interactionService;
    this.findPlayerItemById = options.findPlayerItemById;
    this.elementIdOf = options.elementIdOf;
  }

  /**
   * Fill in the `Selection` instance (provided by `ItemService` after being assembled by `GizmoManager`).
   * @param selection The source for the selected state (from GizmoManager)
   */
  setSelection (selection: Selection): void {
    this.selection = selection;
  }

  /** Sync model and runtime sibling order, then group by hierarchy into drawing priority within the internal components. */
  syncRenderOrder (): void {
    const composition = this.renderer.player.getCompositions()?.[0];

    if (composition == null) {
      return;
    }
    const items = this.store.items;
    const childrenByParent = new Map<string, string[]>();
    const siblingsByParent = new Map<VFXItem, VFXItem[]>();

    // The actual parent of the board element is synthesized internally, while the logical parent is used for model writing, and the actual parent is used for sorting.
    for (const item of items) {
      const playerItem = this.findPlayerItemById(item.id);

      if (!playerItem?.parent) {
        continue;
      }
      const siblings = siblingsByParent.get(playerItem.parent) ?? [];

      siblings.push(playerItem);
      siblingsByParent.set(playerItem.parent, siblings);
      if (item.parentId != null && item.parentId !== '') {
        const children = childrenByParent.get(item.parentId) ?? [];

        children.push(item.id);
        childrenByParent.set(item.parentId, children);
      }
    }

    for (const item of items) {
      const children = childrenByParent.get(item.id);
      const property = item.property as { children?: string[] };

      if (children && property.children) {
        property.children = children;
      }
    }

    // The `orderInParent` function reorders its siblings in place, constructing a complete target order that preserves internal node slots.
    for (const [parent, siblings] of siblingsByParent) {
      const managed = new Set(siblings);
      const target = parent.children.slice();
      let next = 0;

      for (let i = 0; i < target.length; i++) {
        if (managed.has(target[i])) {
          target[i] = siblings[next++];
        }
      }
      for (let i = 0; i < target.length; i++) {
        if (parent.children[i] !== target[i]) {
          target[i].orderInParent = i;
        }
      }
    }

    this.renderer.gotoEdit(undefined, items);
  }

  /**
   * Sync the transformation information of selected elements (VFXItem.transform → ArtisItem.property)
   *
   * Call `ResizeSelectionGizmo` after the drag ends, and write the transform data to `Store`.
   */
  syncSelectedItemsTransform (): void {
    const selectedItemIds = this.selection?.getSelectedIds() ?? [];

    for (const artisItemId of selectedItemIds) {
      this.syncItemTransform(artisItemId);
    }
  }

  /**
   * Synchronize all item transforms (VFXItem.transform → ArtisItem.property).
   *
   * Call the Command after execution, ensuring that the data in the Store is consistent with the Player layer.
   */
  syncAllItemsFromPlayer (): void {
    for (const item of this.store.items) {
      this.syncItemTransform(item.id);
    }
  }

  /**
   * Sync a single element's transform (VFXItem.transform → ArtisItem.property + Scene JSON)
   * @param id elementId or Player runtime instanceId; translate to elementId before entering the Store.
   */
  syncItemTransform (id: string): void {
    // The input parameter `id` can be `instanceId` (for `syncSelectedItemsTransform` which selects the path) or `elementId` (for `syncAllItemsFromPlayer` which traverses the path).
    // In store, item.id is elementId; normalize to elementId before lookup. findPlayerItemById already translates forward.
    const elementId = this.elementIdOf(id) ?? id;
    const artisItem = this.store.items.find(item => item.id === elementId);

    if (!artisItem) {
      return;
    }
    const playerItem = this.findPlayerItemById(elementId);

    if (!playerItem?.transform) {
      return;
    }
    const directRuntimeParentId = playerItem.parent?.getInstanceId?.() ?? playerItem.parentId;
    const directElementParentId = directRuntimeParentId == null
      ? undefined
      : this.elementIdOf(directRuntimeParentId) ?? directRuntimeParentId;
    const directParentIsArtisItem = this.store.items.some(item => item.id === directElementParentId);
    const runtimeParent = !directParentIsArtisItem
      && playerItem.parent?.type === spec.ItemType.composition
      && playerItem.parent?.parent?.type === spec.ItemType.null
      ? playerItem.parent.parent
      : playerItem.parent;
    const runtimeParentId = runtimeParent?.getInstanceId?.()
      ?? (runtimeParent === playerItem.parent ? playerItem.parentId : playerItem.parent?.parentId);
    const sceneRoot = this.renderer.player?.getCompositions?.()?.[0]?.sceneRoot;
    const runtimeParentIsSceneRoot = runtimeParent === sceneRoot
      || runtimeParentId === sceneRoot?.getInstanceId?.();

    artisItem.parentId = runtimeParentIsSceneRoot || this.isSceneMaskNode(runtimeParent)
      ? undefined
      : runtimeParentId == null
        ? undefined
        : this.elementIdOf(runtimeParentId) ?? runtimeParentId;
    const hasFrameComponent = playerItem.getComponent(FrameComponent) != null;

    const {
      position: originPosition,
      rotation: eulerRotation,
      scale: originScale,
    } = decomposeItemTransform(playerItem);
    const rotationArr = eulerRotation.toArray().map(v => roundNumber(v, 2)) as [number, number, number];
    const scaleArr = originScale.toArray();

    this.interactionService.initInteractionPlane(originPosition, eulerRotation);
    const viewPosition = this.interactionService.projectPoint(originPosition);
    const pixelPosition = this.interactionService.getPixelPositionByViewPoint(viewPosition)
      .toArray().map(v => roundNumber(v, POSITION_PRECISION)) as [number, number];

    // Empty nodes (Group / null type without FrameComponent): node matrices provide position; child bounds provide derived dimensions only.
    if (playerItem.type === spec.ItemType.null && !hasFrameComponent) {
      const children = playerItem.children.map(child => this.elementIdOf(child.getInstanceId()) ?? child.getInstanceId());
      const containerSize = new Vector2(
        this.interactionService.viewportParam.width,
        this.interactionService.viewportParam.height,
      );
      const viewBox = getItemViewBox(playerItem, containerSize);

      const viewBoxSize = viewBox.getSize();
      const center = viewBox.getCenter();
      const groupPixelPosition = this.interactionService.getPixelPositionByViewPoint(center)
        .toArray().map(v => roundNumber(v, POSITION_PRECISION)) as [number, number];
      const pixelSize = this.interactionService.getPixelSizeByViewSize(viewBoxSize)
        .toArray().map(v => roundNumber(v, 2)) as [number, number];

      if (isGroupItem(artisItem)) {
        artisItem.property.children = children;
      }
      artisItem.property.position = groupPixelPosition;
      artisItem.property.rotation = rotationArr;
      artisItem.property.scale = [scaleArr[0], scaleArr[1]];
      artisItem.property.width = pixelSize[0];
      artisItem.property.height = pixelSize[1];
      artisItem.visible = playerItem.isVisible;

      return;
    }

    if (isGeometryItem(artisItem)) {
      const unit = this.interactionService.getWorldSizeByPixelSize(new Vector2(1, 1)).x;

      artisItem.property.position = pixelPosition;
      artisItem.property.rotation = rotationArr;
      artisItem.property.scale = [scaleArr[0], scaleArr[1]];
      syncGeometry(artisItem, playerItem, unit);

      return;
    }

    // Normal elements (including `FrameComponent`'s `null` type): Calculate using the own `transform`.
    const startSize = playerItem.transform.size.toArray();
    const pixelSize = this.interactionService.getPixelSizeByWorldSize(
      new Vector3(startSize[0], startSize[1], 0),
    ).toArray().map(v => roundNumber(v, 2)) as [number, number];

    artisItem.property.position = pixelPosition;
    artisItem.property.rotation = rotationArr;
    artisItem.property.width = pixelSize[0];
    artisItem.property.height = pixelSize[1];
    artisItem.property.scale = [scaleArr[0], scaleArr[1]];

    if (isRichTextItem(artisItem)) {
      const component = playerItem.getComponent(RichTextComponent);

      if (component != null) {
        const unit = this.interactionService.getPixelSizeByWorldSize(new Vector3(RICH_TEXT_WORLD_UNIT, RICH_TEXT_WORLD_UNIT, 0));

        Object.assign(artisItem.property, readRichTextLayout(component));
        artisItem.property.scale = [scaleArr[0] * unit.x, scaleArr[1] * unit.y];
      }
    } else if (isTextItem(artisItem)) {
      const textComponent = playerItem.getComponent(TextComponent);

      if (textComponent != null) {
        // Round text-box dimensions upward to two decimal places to avoid narrower text wrapping after reload.
        artisItem.property.width = ceilTextSize(textComponent.textLayout.width);
        artisItem.property.height = ceilTextSize(textComponent.textLayout.height);
        artisItem.property.fontSize = textComponent.textStyle.fontSize;
        artisItem.property.lineHeight = textComponent.textLayout.lineHeight;
      }
    }
  }

  /**
   * Check whether the parent is a SceneArtis-injected mask node that must stay out of the business hierarchy.
   * @param item Check the Player node.
   * @returns Is an internal mask node.
   */
  private isSceneMaskNode (item: VFXItem | undefined): boolean {
    if (item == null) {
      return false;
    }
    const runtimeItem = item as SceneMaskRuntimeItem;

    if (runtimeItem.__isSceneMaskFrame === true) {
      return true;
    }
    try {
      const options = runtimeItem.getContent?.()?.options
        ?? (runtimeItem.definition?.content as SceneMaskContent | undefined)?.options;

      return options?.__isSceneMaskFrame === true;
    } catch {
      const options = (runtimeItem.definition?.content as SceneMaskContent | undefined)?.options;

      return options?.__isSceneMaskFrame === true;
    }
  }
}
