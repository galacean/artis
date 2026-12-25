/**
 * Pure model for canvas selection classification and toolbar visibility.
 *
 * Classify selections by ItemSchema type and count; each scenario determines whether the corresponding
 * floating toolbar buttons are visible or disabled. Keep every function pure,
 * without Artis instance or React state references, for independent unit testing.
 */

import type { ItemSchema } from '@galacean/artis';
import { ArtisItemType, AlignType, DistributeType } from '@galacean/artis';

/** Selection scenario categories. */
export type SelectionCategory =
  | 'empty'
  | 'single-shape'
  | 'single-pen'
  | 'single-image'
  | 'single-video'
  | 'single-effect'
  | 'single-text'
  | 'single-generator'
  | 'single-card'
  | 'single-frame'
  | 'single-group'
  | 'multi-groupable'
  | 'multi-mixed'

/** Check whether an item supports CanvasLayersPanel. */
export function supportsCanvasLayersPanel (schema: Pick<ItemSchema, 'type'> | undefined): boolean {
  return schema?.type === ArtisItemType.GROUP
    || schema?.type === ArtisItemType.FRAME
    || schema?.type === ArtisItemType.EFFECTS;
}

/** How opening a context menu affects the canvas selection. */
export type ContextSelectionAction =
  | { type: 'keep' }
  | { type: 'select'; itemId: string }
  | { type: 'clear' }

type SelectionBounds = {
  min: { x: number; y: number };
  max: { x: number; y: number };
}

/** Check whether canvas coordinates fall within the valid selection bounding box, including its boundary. */
export function isPointInSelectionBounds (x: number, y: number, bounds?: SelectionBounds): boolean {
  if (!bounds
    || !Number.isFinite(bounds.min.x)
    || !Number.isFinite(bounds.min.y)
    || !Number.isFinite(bounds.max.x)
    || !Number.isFinite(bounds.max.y)) {
    return false;
  }

  return x >= bounds.min.x && x <= bounds.max.x && y >= bounds.min.y && y <= bounds.max.y;
}

/** Preserve the current selection when opening a context menu within its bounding box. */
export function shouldKeepContextSelection (
  selectedIds: readonly string[],
  x: number,
  y: number,
  bounds?: SelectionBounds,
): boolean {
  return selectedIds.length > 0 && isPointInSelectionBounds(x, y, bounds);
}

/**
 * Determine whether opening a context menu should change the selection.
 *
 * Let the caller preserve selections within selected item bounds so menu handling cannot replace an item with its child.
 */
export function resolveContextSelectionAction (
  hitIds: readonly string[],
  selectedIds: readonly string[],
  keepSelection: boolean,
): ContextSelectionAction {
  if (keepSelection) {
    return { type: 'keep' };
  }
  const hitId = hitIds[0];

  if (hitId) {
    return { type: 'select', itemId: hitId };
  }

  return selectedIds.length > 0 ? { type: 'clear' } : { type: 'keep' };
}

/** Extract creation information from ItemSchema.extension. */
export type CreativeExtInfo = {
  /** Generation prompt. */
  prompt?: string;
  /** Model name used. */
  model?: string;
  /** Reference asset descriptions or URLs. */
  references?: string[] | string;
  /** Video duration in seconds. */
  duration?: number;
  /** Aspect ratio, such as "16:9". */
  ratio?: string;
  /** Resolution, such as "1080x1920". */
  resolution?: string;
}

/** Extract creation information (prompt, model, etc.) from ItemSchema. */
export function getCreativeInfo (schema: ItemSchema): CreativeExtInfo {
  const ext = (schema.extension ?? {});
  const creative = (ext.creative ?? {}) as Record<string, unknown>;
  const extInfo = (creative.extInfo ?? {}) as Record<string, unknown>;
  const customOutput = extInfo.customOutput as Record<string, unknown> | undefined;
  const output = customOutput ?? {};

  return {
    prompt: typeof output.prompt === 'string' ? output.prompt : undefined,
    model: typeof output.model === 'string' ? output.model : undefined,
    references: Array.isArray(output.videoReference)
      ? output.videoReference.filter((item): item is string => typeof item === 'string')
      : Array.isArray(ext.references) ? ext.references.filter((item): item is string => typeof item === 'string') : undefined,
    duration: typeof output.duration === 'number' ? output.duration : undefined,
    ratio: typeof ext.ratio === 'string' ? ext.ratio : undefined,
    resolution: typeof ext.resolution === 'string' ? ext.resolution : undefined,
  };
}

/** Check whether an item has generation information to decide whether to show the Info button. */
export function hasGenerationInfo (schema: ItemSchema): boolean {
  const info = getCreativeInfo(schema);

  return Boolean(info.prompt || info.model || info.references || info.ratio || info.resolution);
}

/** Classify the selection. */
export function classifySelection (schemas: ItemSchema[]): SelectionCategory {
  if (schemas.length === 0) {
    return 'empty';
  }
  if (schemas.length === 1) {
    const schema = schemas[0];

    switch (schema.type) {
      case ArtisItemType.SHAPE:
        return 'single-shape';
      case ArtisItemType.PEN:
        return 'single-pen';
      case ArtisItemType.SPRITE:
        return 'single-image';
      case ArtisItemType.VIDEO:
        return 'single-video';
      case ArtisItemType.EFFECTS:
        return 'single-effect';
      case ArtisItemType.TEXT:
      case ArtisItemType.RICH_TEXT:
        return 'single-text';
      case ArtisItemType.GENERATOR:
        return 'single-generator';
      case ArtisItemType.CARD:
        return 'single-card';
      case ArtisItemType.FRAME:
        return 'single-frame';
      case ArtisItemType.GROUP:
        return 'single-group';
      default:
        return 'single-card';
    }
  }

  return canGroup(schemas) ? 'multi-groupable' : 'multi-mixed';
}

/**
 * Check whether multiple selected items can be grouped.
 *
 * Items can be grouped when all can be children (shapes / pen paths / images / videos / text / animations / generators / cards,
 * in any combination), or these leaf items plus existing Groups, retained as nested subgroups of the new group.
 *
 * Items cannot be grouped when an artboard is included (Frame cannot be nested in Group), or other non-nestable types are present.
 */
export function canGroup (schemas: ItemSchema[]): boolean {
  if (schemas.length <= 1) {
    return false;
  }
  const types = new Set(schemas.map(s => s.type));

  if (types.has(ArtisItemType.FRAME)) {
    return false;
  }
  const groupableTypes = new Set<ItemSchema['type']>([
    ArtisItemType.SHAPE,
    ArtisItemType.PEN,
    ArtisItemType.SPRITE,
    ArtisItemType.VIDEO,
    ArtisItemType.TEXT,
    ArtisItemType.RICH_TEXT,
    ArtisItemType.EFFECTS,
    ArtisItemType.GENERATOR,
    ArtisItemType.CARD,
    ArtisItemType.GROUP,
  ]);

  for (const t of types) {
    if (!groupableTypes.has(t)) {
      return false;
    }
  }

  return true;
}

/** Single-item toolbar visibility rules. */
export type ElementToolbarVisibility = {
  info: boolean;
  download: boolean;
  addToChat: boolean;
  /** Show font/size/color/stroke/alignment controls when a text item is selected. */
  textControls: boolean;
  /** Show layout/size controls when an artboard is selected. */
  frameControls: boolean;
  /** Whether to show the hierarchy panel toggle (supported only by container items). */
  layersPanel: boolean;
}

/** Get button visibility for the single-item toolbar. */
export function getElementToolbarVisibility (category: SelectionCategory, schema: ItemSchema): ElementToolbarVisibility {
  switch (category) {
    case 'single-image':
      return { info: Boolean(getCreativeInfo(schema).prompt), download: true, addToChat: true, textControls: false, frameControls: false, layersPanel: false };
    case 'single-video':
      return { info: Boolean(getCreativeInfo(schema).prompt), download: true, addToChat: true, textControls: false, frameControls: false, layersPanel: false };
    case 'single-effect':
      return { info: false, download: true, addToChat: true, textControls: false, frameControls: false, layersPanel: true };
    case 'single-text':
      return { info: false, download: true, addToChat: true, textControls: true, frameControls: false, layersPanel: false };
    case 'single-generator':
      return { info: false, download: true, addToChat: true, textControls: false, frameControls: false, layersPanel: false };
    case 'single-shape':
    case 'single-pen':
    case 'single-card':
      return { info: false, download: true, addToChat: true, textControls: false, frameControls: false, layersPanel: false };
    case 'single-frame':
      return { info: false, download: true, addToChat: true, textControls: false, frameControls: true, layersPanel: true };
    case 'single-group':
      return { info: false, download: true, addToChat: true, textControls: false, frameControls: false, layersPanel: true };
    default:
      return { info: false, download: false, addToChat: false, textControls: false, frameControls: false, layersPanel: false };
  }
}

/** Group/marquee-selection toolbar visibility rules. */
export type GroupToolbarVisibility = {
  ungroup: boolean;
  group: boolean;
  download: boolean;
  align: boolean;
  distribute: boolean;
  smartLayout: boolean;
  addToChat: boolean;
  layersPanel: boolean;
  distributeDisabled: boolean;
}

/** Get button visibility and disabled states for the group/multi-selection toolbar. */
export function getGroupToolbarVisibility (category: SelectionCategory, schemas: ItemSchema[]): GroupToolbarVisibility {
  const count = schemas.length;
  const distributeDisabled = count < 3;

  switch (category) {
    case 'single-group':
      return {
        ungroup: true,
        group: false,
        download: true,
        align: false,
        distribute: false,
        smartLayout: true,
        addToChat: true,
        layersPanel: true,
        distributeDisabled,
      };
    case 'single-shape':
    case 'single-pen':
    case 'single-image':
    case 'single-video':
    case 'single-effect':
    case 'single-text':
    case 'single-generator':
    case 'single-card':
    case 'single-frame':
      return {
        ungroup: false,
        group: false,
        download: true,
        align: false,
        distribute: false,
        smartLayout: false,
        addToChat: false,
        layersPanel: false,
        distributeDisabled,
      };
    case 'multi-groupable':
      return {
        ungroup: false,
        group: true,
        download: true,
        align: true,
        distribute: true,
        smartLayout: true,
        addToChat: true,
        layersPanel: false,
        distributeDisabled,
      };
    case 'multi-mixed':
      return {
        ungroup: false,
        group: false,
        download: false,
        align: false,
        distribute: false,
        smartLayout: false,
        addToChat: true,
        layersPanel: false,
        distributeDisabled,
      };
    default:
      return {
        ungroup: false,
        group: false,
        download: false,
        align: false,
        distribute: false,
        smartLayout: false,
        addToChat: false,
        layersPanel: false,
        distributeDisabled,
      };
  }
}

/** Six alignment modes. */
export const ALIGN_TYPES: AlignType[] = [
  AlignType.LEFT,
  AlignType.HORIZONTAL_CENTER,
  AlignType.RIGHT,
  AlignType.TOP,
  AlignType.VERTICAL_CENTER,
  AlignType.BOTTOM,
];

/** Two even-distribution modes. */
export const DISTRIBUTE_TYPES: DistributeType[] = [
  DistributeType.HORIZONTAL_SPACING,
  DistributeType.VERTICAL_SPACING,
];
