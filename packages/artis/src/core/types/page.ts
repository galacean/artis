import type { ItemSchema } from './item-schema';
import type { ArtisItem } from '../item';
import type { GlobalLayoutMode } from '../../utils';
import type { ViewportFitShiftParam } from './view';

/** Page interaction and layout options during runtime. */
export type PageOptions = {
  /** Is asynchronous loading of page resources? */
  asyncMode: boolean;
  /** Display the preview of the safety zone. */
  safeAreaPreview: boolean;
  /** Whether item snapping is enabled. */
  adsorption: boolean;
}

/** Element instance data used by Artis during runtime. */
export type ArtisData = {
  ruler?: RulerSceneData;
  /** Current page element instance. */
  items: ArtisItem[];
}

/** Initialize Artis with the Element Schema data. */
export type InitArtisData = {
  ruler?: RulerSceneData;
  /** Create the element Schema. */
  items: ItemSchema[];
}

/** Automatically arrange page layout parameters. */
export type PageAutoLayoutParam = {
  /** Arrange mode; use default mode when omitted. */
  mode?: GlobalLayoutMode;
  /** The ID of the elements participating in the layout; use the entire direct child elements of the target container if not specified. */
  ids?: string[];
  /**
   * Container (group / artboard) ID. When provided, arrange only its direct children,
   * rather than top-level page items; if ids is omitted, include all direct children,
   * Select elements from child elements only when specified IDs are present.
   */
  parentId?: string;
  /** Does the viewport focus on the layout result. */
  focus?: boolean;
  /** Element spacing. */
  gap?: number;
  /** Page or container edge safety zone offset. */
  padding?: ViewportFitShiftParam;
}

/** Persistent viewport, layout, and interaction configuration. */
export type ArtisPageConfig = {
  /** Is the preview using the safe area? */
  safeAreaPreview: boolean;
  /** Scale value. */
  zoom: number;
  /** Whether snapping is enabled. */
  adsorption: boolean;
  /** Asynchronous mode. */
  asyncMode: boolean;
  /** Shift. */
  translation: [number, number];
}

/** The current serializable properties of the page. */
export type PageProperty = {
  /** Is the preview using the safe area? */
  safeAreaPreview: boolean;
  /** Scale value. */
  zoom: number;
  /** Shift. */
  translation: [number, number];
  /** Whether snapping is enabled. */
  adsorption: boolean;
  /** Asynchronous mode. */
  asyncMode: boolean;
}

/** The ID of the currently selected and loading elements on the page. */
export type ActiveData = {
  /** List of selected elements. */
  selectedItems: string[];
  /** The list of loaded elements. */
  loadingItems: string[];
}

/** The origin of the scene ruler is aligned with the reference line; no playback JSONScene is written. The display switch is managed by user preferences. The reference line is relative to the origin, measured in document design pixels. */
export type RulerSceneData = {
  origin: { x: number; y: number };
  guides: { horizontal: number[]; vertical: number[] };
};

export function normalizeRulerData (input?: Partial<RulerSceneData>): RulerSceneData {
  const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

  return {
    origin: {
      x: finite(input?.origin?.x) ? input.origin.x : 0,
      y: finite(input?.origin?.y) ? input.origin.y : 0,
    },
    guides: {
      horizontal: (input?.guides?.horizontal ?? []).filter(finite),
      vertical: (input?.guides?.vertical ?? []).filter(finite),
    },
  };
}
