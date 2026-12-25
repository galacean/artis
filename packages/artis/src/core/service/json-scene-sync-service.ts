import { ShapeComponent, spec } from '../../shared';
import type { VFXItem } from '../../shared';
import { snapshotGeometryComponent } from '../item/geometry-projection';
import { FrameItem, EffectsItem } from '../item';
import type { ArtisItem } from '../item';
import type { SceneEditorStore } from '../store';
import { findPlayerItemByInstanceId } from '../renderer';
import type { Renderer } from '../renderer';
import type { IOPlugin } from '../plugin/io-plugin';
import { addItemInfoToScene, deleteItemInfoFromScene } from '../scene-io/protocol/item-operations';
import { mergeSubScene } from '../scene-io/protocol/composition-operations';
import type { ItemSchema } from '../types';
import { createFrameCompositionScene } from '../scene-io/protocol';
import { deepClone, isEqual } from '../../utils';
import type { ItemService } from './item';
import { createArtisItemVFXData, registerSceneItemDataPaths, syncArtisItemToVFXItemData } from '../scene-io';
import type { ArtisItemRuntimeProjection } from '../scene-io';

/**
 * @internal
 * Render data to the current JSONScene; SceneEditorStore manages the editing states of rulers and other elements.
 */
export class JsonSceneSyncService {
  private readonly serializeCustomItem?: ItemService['serializeCustomItem'];
  private store: SceneEditorStore;
  private renderer: Renderer;
  /** IO plugin for serializing complete resource sequences. */
  private ioPlugin?: IOPlugin;
  private readonly baselines = new WeakMap<spec.JSONScene, Map<string, { schema: ItemSchema; definitionId: string }>>();

  /**
   * Inject scene storage and runtime query dependencies; resource references are from the submitted edit model.
   * @param deps "dependencies"
   */
  constructor (deps: { store: SceneEditorStore; renderer: Renderer; serializeCustomItem?: ItemService['serializeCustomItem'] }) {
    this.store = deps.store;
    this.serializeCustomItem = deps.serializeCustomItem;
    this.renderer = deps.renderer;
  }

  /**
   * Set the IO plugin for resource serialization.
   * @param ioPlugin IO plugin
   */
  setIOPlugin (ioPlugin?: IOPlugin): void {
    this.ioPlugin = ioPlugin;
  }

  /**
   * Record the editing model at load time. Later write back only command-modified properties, not one animated Player frame as initial data.
   * @param scene scene
   * @param items The assembled editing element
   */
  captureBaseline (scene: spec.JSONScene, items: readonly ArtisItem[]): void {
    this.baselines.set(scene, new Map(items.map(item => [item.id, {
      schema: deepClone(item.toSchema(true)),
      definitionId: this.readDefinitionId(this.findPlayerItem(item.vfxItemId)) ?? item.id,
    }])));
  }

  /**
   * Synchronize the current scene's complete editing set, including creation, updates, and deletion.
   * @param items All editable elements in the current scene.
   */
  syncDirty (items: ArtisItem[]): void {
    const entry = this.store.getMutableEntry();

    if (!entry) {
      return;
    }
    const { scene } = entry;
    const baseline = this.baselines.get(scene) ?? new Map<string, { schema: ItemSchema; definitionId: string }>();
    const pending = new Map(items.map(item => [item.id, item]));
    let mutated = false;

    for (const [id, previous] of baseline) {
      if (!pending.has(id)) {
        mutated = deleteItemInfoFromScene(scene, previous.definitionId) !== undefined || mutated;
        baseline.delete(id);
      }
    }

    /** @param item The element to be written. */
    const sync = (item: ArtisItem): void => {
      pending.delete(item.id);
      const parent = item.parentId !== undefined ? pending.get(item.parentId) : undefined;

      if (parent) {
        sync(parent);
      }
      const previous = baseline.get(item.id);
      const current = item.toSchema(true);

      if (previous && isEqual(previous.schema, current)) {
        return;
      }
      if (this.syncItemIntoScene(item, scene, previous?.schema)) {
        mutated = true;
      }
      const definitionId = this.readDefinitionId(this.findPlayerItem(item.vfxItemId));

      baseline.set(item.id, {
        schema: deepClone(current),
        definitionId: scene.items.find(candidate => candidate.id === definitionId)?.id ?? item.id,
      });
    };

    pending.forEach(sync);
    this.baselines.set(scene, baseline);
    if (mutated) {
      this.store.markSceneMutated(entry.id);
    }
  }

  /**
   * Write the element's static field to the scene. Insert a new element when missing.
   * @param artisItem Write back to ArtisItem
   * @param scene "target JSONScene"
   * @param previous Last saved version of the edited model
   * @returns Does the write-back actually occur?
   */
  private syncItemIntoScene (artisItem: ArtisItem, scene: spec.JSONScene, previous?: ItemSchema): boolean {
    // 1. The `SceneArtis` Store uses the `Player instance ID`; the `definition ID` is the original JSON item ID.
    const playerItem = this.findPlayerItem(artisItem.vfxItemId);
    const definitionId = this.readDefinitionId(playerItem) ?? artisItem.id;
    const jsonItem = scene.items?.find(item => item.id === definitionId)
      ?? scene.items?.find(item => item.id === artisItem.id);

    if (!jsonItem) {
      // Elements created within a session are not present in the original JSON, so they must be serialized and inserted to persist and export them.
      // Only SceneArtis uses this service; Artis assembles exports live through IOPlugin.exportScene, so insert affects only SceneArtis.
      return this.insertItemIntoScene(artisItem, scene, playerItem);
    }

    const custom = this.serializeCustomItem?.(artisItem);
    let customChanged = false;

    if (custom) {
      const values = deepClone({ ...custom.item, id: jsonItem.id });

      for (const [key, value] of Object.entries(values)) {
        if (!isEqual(Reflect.get(jsonItem, key), value)) { Reflect.set(jsonItem, key, value); customChanged = true; }
      }
      scene.components ??= [];
      for (const data of custom.components) {
        const component = deepClone({ ...data, item: { id: jsonItem.id } });
        const index = scene.components.findIndex(current => current.id === component.id);

        if (index === -1) { scene.components.push(component); customChanged = true; } else if (!isEqual(scene.components[index], component)) { scene.components[index] = component; customChanged = true; }
      }
      registerSceneItemDataPaths(scene, jsonItem);
    }
    const projection = playerItem ? this.createRuntimeProjection(playerItem, artisItem.parentId) : undefined;

    return syncArtisItemToVFXItemData(artisItem, jsonItem, scene, projection, previous) || customChanged;
  }

  /**
   * Find the current running element by Player instance ID.
   * @param runtimeId The ID of the Player instance.
   * @returns Return the current running element; undefined is returned when Player is not ready.
   */
  private findPlayerItem (runtimeId: string): VFXItem | undefined {
    try {
      const composition = this.renderer.player.getCompositions()?.[0];

      return findPlayerItemByInstanceId(composition?.items, runtimeId);
    } catch {
      return undefined;
    }
  }

  /**
   * Read the JSON definition ID before the runtime element is loaded.
   * @param playerItem Current element being executed
   * @returns returns undefined if the definition ID does not exist.
   */
  private readDefinitionId (playerItem: VFXItem | undefined): string | undefined {
    const definitionId = (playerItem as { definition?: { id?: unknown } } | undefined)?.definition?.id;

    return typeof definitionId === 'string' && definitionId.length > 0 ? definitionId : undefined;
  }

  /**
   * Extract local transforms and definition parent ID from Player for direct GE JSON writeback.
   * @param playerItem Current element being executed
   * @param parentRuntimeId Store's runtime parent ID
   */
  private createRuntimeProjection (
    playerItem: VFXItem,
    parentRuntimeId?: string,
  ): ArtisItemRuntimeProjection {
    const { position, scale, size } = playerItem.transform;
    const rotation = playerItem.transform.getRotation();

    return {
      geometry: snapshotGeometryComponent(playerItem.getComponent(ShapeComponent)),
      parentId: this.getParentDefinitionId(playerItem, parentRuntimeId),
      transform: {
        position: { x: position.x, y: position.y, z: position.z },
        eulerHint: { x: rotation.x, y: rotation.y, z: rotation.z },
        size: { x: size.x, y: size.y },
        scale: { x: scale.x, y: scale.y, z: scale.z },
      },
    };
  }

  /**
   * @param item Run-time element
   * @param parentId Store's parent element ID
   */
  private getParentDefinitionId (item: VFXItem | undefined, parentId?: string): string | undefined {
    if (parentId == null || parentId === '') {
      return undefined;
    }

    return this.readDefinitionId(item?.parent ?? this.findPlayerItem(parentId)) ?? parentId;
  }

  /**
   * @param artisItem Add a new element
   * @param scene Current scenario
   * @param playerItem Run-time element
   */
  private insertItemIntoScene (artisItem: ArtisItem, scene: spec.JSONScene, playerItem?: VFXItem): boolean {
    let subScene: spec.JSONScene | undefined;

    if (artisItem instanceof FrameItem && artisItem.subCompositionItemId) {
      const { width, height } = artisItem.property;

      subScene = createFrameCompositionScene([width, height], artisItem.name, artisItem.subCompositionItemId);
    } else if (artisItem instanceof EffectsItem) {
      subScene = artisItem.effectsScene;
    }

    const assets = subScene ? undefined : this.ioPlugin?.serializeItemWithAssets(artisItem.id);
    const item = assets?.item ?? createArtisItemVFXData(artisItem);

    if (!item) {
      return false;
    }
    const parentId = this.getParentDefinitionId(playerItem, artisItem.parentId);

    if (scene.items?.some(candidate => candidate.id === parentId) === true) {
      item.parentId = parentId;
    } else {
      delete item.parentId;
    }

    if (assets) {
      if (assets.images.length) { (scene.images ??= []).push(...assets.images); }
      if (assets.videos.length) { (scene.videos ??= []).push(...assets.videos); }
      if (assets.textures.length) { (scene.textures ??= []).push(...assets.textures); }
      if (assets.fonts.length) {
        const fonts: (spec.FontBase | spec.FontDefine)[] = scene.fonts ??= [];

        for (const font of assets.fonts) {
          if (!fonts.some(existing => 'fontFamily' in existing && existing.fontFamily === font.fontFamily)) {
            fonts.push(font);
          }
        }
      }
      addItemInfoToScene(scene, assets);

      return true;
    }

    if (subScene?.compositions && subScene.compositions.length > 0) {
      const existing = scene.compositions?.find(comp => comp.id === subScene.compositionId);

      item.refId = (existing ?? mergeSubScene(scene, subScene)).id;
      item.type = spec.ItemType.composition;
    }
    this.moveInlineComponentsToPool(item, scene);
    (scene.items ??= []).push(item);
    registerSceneItemDataPaths(scene, item);

    return true;
  }

  /**
   * @param item draft element
   * @param scene Current scenario
   */
  private moveInlineComponentsToPool (item: spec.VFXItemData, scene: spec.JSONScene): void {
    const components = item.components.filter((component): component is spec.ComponentData =>
      typeof (component as { dataType?: unknown }).dataType === 'string');

    if (components.length) {
      const pool = scene.components ??= [];

      for (const component of components) {
        if (!pool.some(current => current.id === component.id)) {
          pool.push(component);
        }
      }
      item.components = components.map(({ id }) => ({ id }));
    }
  }
}
