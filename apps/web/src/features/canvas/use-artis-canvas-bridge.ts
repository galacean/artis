import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  Artis,
  Box2,
  Vector2,
  GlobalLayoutMode,
  ArtisItemType,
  isEffectsItem,
  OfficialStateId,
  ItemCreateType,
} from '@galacean/artis';
import type {
  AlignType,
  DistributeType,
  ReorderType,
  RichTextOptions,
  StateId,
  ItemSchema,
  AssetImportCommandInput,
} from '@galacean/artis';
import { createArtisCanvasBridge } from '@galacean/artis-agent-sdk';
import type { CanvasBridge } from '@galacean/artis-agent-sdk';
import type { CanvasDelta, CanvasElement, CanvasSnapshot } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasDocumentResponse, MediaModelDescriptor } from '@galacean/artis-app-protocol';
import { productConfig } from 'virtual:product-config';
import type { AssetAttachment } from '@galacean/artis-app-protocol';
import { AppClient } from '../../shared/api/app-client';
import { translate as t, LocalizedError, localizedMessage, renderMessage, useDisplayMessage } from '../../shared/i18n/react';
import type { DisplayMessage } from '../../shared/i18n/react';
import { canvasBackgroundConfig, canvasGizmoConfigs } from './canvas-theme';
import type { CanvasBackground } from './canvas-theme';
import { bindCanvasTheme } from './canvas-theme-binding';
import { getTheme } from '../theme/theme-store';
import { projectAssetURL } from '../../shared/project-asset';
import type { CanvasSessionOptions, CanvasSaveStatus, CanvasRunCapture, CanvasProposalCapture } from './canvas-session';
import { WorkspaceCanvasSession } from '../collaboration/workspace-canvas-session';
import type { ConnectionState } from '../collaboration/collaboration-connection';
import { CanvasExportService } from './canvas-export-service';
import { parseGePreviewSize } from './canvas-upload-prepare';
import type { CropBox } from './canvas-image-crop-model';
import type { ExpandBox } from './canvas-image-expand-model';
import { expandModelAvailabilityMessage, expandModelDescriptors } from './canvas-image-expand-model';
import { CanvasImageExpandController } from './canvas-image-expand-controller';
import type { ImageExpandProgress, ImageExpandState } from './canvas-image-expand-controller';
import { isSameRichTextSelection } from './canvas-text-style-utils';
import type { RichTextSelectionState } from './canvas-text-style-utils';
import {
  applyCanvasTextPropertyUpdate,
  bindRichTextSelectionEvents,
  canSetCanvasFontFamily,
  readRichTextSelectionState,
} from './rich-text/rich-text-bridge-adapter';
import { workspaceCardType } from '../code-workspace/document-card';
import { projectFileSchema, PROJECT_FILE_CARD } from '../../shared/project-file';
import { AnnotationSurfaceRegistry } from '../annotations/surface';
import { annotationScene } from '../annotations/scene';

type OperationsOpenText = {
  openTextGizmo?(itemId: string): void;
}

type CanvasInteractionState = {
  stateId: StateId;
  itemCreateType?: ItemCreateType;
}

/** Child nodes for the left hierarchy panel: groups / artboards use Store ArtisItem children; animations use runtime subcomposition items. */
export type LayerNode = {
  /** Item identity: Store children use ArtisItem id; animation subcomposition layers use runtime instanceId. */
  id: string;
  name: string;
  /** Editing item type, or the equivalent type mapped from an animation subcomposition layer. */
  type: ItemSchema['type'];
  /** Card subtype used to map cards with different purposes to their icons. */
  cardType?: string;
  visible: boolean;
  locked?: boolean;
  /** 'store' supports undoable commands; 'effects' denotes runtime animation subcomposition layers toggled within the session. */
  source: 'store' | 'effects';
  /** When source === 'effects', record the owning animation item ID to locate the subcomposition. */
  effectRootId?: string;
  children: LayerNode[];
}

const LAYER_TREE_MAX_DEPTH = 24;
const DEFAULT_STATE_ID: StateId = OfficialStateId.MOVE;
const MOVE_STATE_ID: StateId = OfficialStateId.MOVE;
const HAND_STATE_ID: StateId = OfficialStateId.HAND;
const ITEM_CREATE_STATE_ID: StateId = OfficialStateId.ITEM_CREATE;
const IMAGE_CUT_STATE_ID: StateId = OfficialStateId.IMAGE_CUT;
const IMAGE_EXPAND_STATE_ID: StateId = OfficialStateId.IMAGE_EXPAND;

/**
 * Recursively build group / artboard child trees directly from Store ArtisItem children and schema visibility.
 */
function buildStoreLayerTree (artis: Artis, rootId: string, visited = new Set<string>(), depth = 0): LayerNode[] {
  if (depth > LAYER_TREE_MAX_DEPTH || visited.has(rootId)) {
    return [];
  }
  const childIds = artis.operations.getChildrenIds(rootId);
  const nodes: LayerNode[] = [];

  for (const childId of childIds) {
    if (visited.has(childId)) {
      continue;
    }
    visited.add(childId);
    const schema = artis.operations.getItemSchema(childId);

    if (!schema) {
      continue;
    }
    const nodeId = schema.id ?? childId;

    nodes.push({
      id: nodeId,
      name: schema.name ?? '',
      type: schema.type,
      ...(schema.type === ArtisItemType.CARD ? { cardType: schema.property.cardType } : {}),
      visible: schema.visible !== false,
      locked: schema.isLocked === true,
      source: 'store',
      children: buildStoreLayerTree(artis, nodeId, visited, depth + 1),
    });
  }

  return nodes;
}

/** Reserved dimensions for placing generated media at default positions. */
const MEDIA_PLACEHOLDER_SIZE = 1024;
const MEDIA_PLACEMENT_GAP = 20;
const MEDIA_WRAP_THRESHOLD = 12000;

type PlacedBox = { left: number; top: number; right: number; bottom: number };

/** Read top-level item bounds, with position representing the center. */
function readTopLevelBoxes (artis: Artis): PlacedBox[] {
  const boxes: PlacedBox[] = [];
  const items = artis.element.getSchemas();
  const frameIds = new Set(items.filter(item => item.type === ArtisItemType.FRAME).map(item => item.id));

  for (const item of items) {
    const { position, width, height, scale } = item.property as { position?: number[]; width?: number; height?: number; scale?: number[] };

    if (item.type === ArtisItemType.GROUP || (item.parentId && frameIds.has(item.parentId)) || !position || typeof width !== 'number' || typeof height !== 'number') {
      continue;
    }
    const w = width * (scale?.[0] ?? 1);
    const h = height * (scale?.[1] ?? 1);

    boxes.push({ left: position[0] - w / 2, top: position[1] - h / 2, right: position[0] + w / 2, bottom: position[1] + h / 2 });
  }

  return boxes;
}

/** Place to the right, top-aligned with the rightmost item; beyond the wrapping threshold, place below and align to the content's left edge. */
function nextMediaTopLeft (boxes: PlacedBox[]): [number, number] {
  const rightmost = boxes.reduce((best, box) => box.right > best.right ? box : best);
  const left = rightmost.right + MEDIA_PLACEMENT_GAP;

  if (left <= MEDIA_WRAP_THRESHOLD) {
    return [left, rightmost.top];
  }

  return [Math.min(...boxes.map(box => box.left)), Math.max(...boxes.map(box => box.bottom)) + MEDIA_PLACEMENT_GAP];
}

/** Restore the top-left anchor if resource loading resizes media placed using reserved dimensions. */
function keepMediaTopLeft (artis: Artis, anchors: Map<string, { left: number; top: number; width: number; height: number }>): void {
  const off = (): void => {
    window.clearTimeout(timer);
    artis.off('scene.datachange', onChange);
  };
  const onChange = (): void => {
    for (const [id, anchor] of anchors) {
      const schema = artis.operations.getItemSchema(id);
      const { width, height } = (schema?.property ?? {}) as { width?: number; height?: number };

      if (typeof width !== 'number' || typeof height !== 'number' || (width === anchor.width && height === anchor.height)) {
        continue;
      }
      anchors.delete(id);
      artis.command.execute('item.updateProperty', { itemId: id, property: { position: [anchor.left + width / 2, anchor.top + height / 2] } });
    }
    if (anchors.size === 0) {
      off();
    }
  };
  const timer = window.setTimeout(off, 60_000);

  artis.on('scene.datachange', onChange);
}

/** Place images/videos without position above-aligned to the right of existing items, or left-aligned below. */
function placeUnpositionedMedia (artis: Artis, args: Record<string, unknown>): Record<string, unknown> {
  const source = args.schemas;
  const list = Array.isArray(source) ? source : [source];
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
  const targets = list.filter((schema): schema is Record<string, unknown> & { id: string; property: Record<string, unknown> } =>
    isRecord(schema) && (schema.type === 'sprite' || schema.type === 'video') && typeof schema.id === 'string'
    && isRecord(schema.property) && schema.property.position === undefined && schema.parentId === undefined);

  if (targets.length === 0) {
    return args;
  }
  const boxes = readTopLevelBoxes(artis);
  const positionById = new Map<string, [number, number]>();
  const anchors = new Map<string, { left: number; top: number; width: number; height: number }>();

  for (const schema of targets) {
    const sized = typeof schema.property.width === 'number' && typeof schema.property.height === 'number';
    const width = typeof schema.property.width === 'number' ? schema.property.width : MEDIA_PLACEHOLDER_SIZE;
    const height = typeof schema.property.height === 'number' ? schema.property.height : MEDIA_PLACEHOLDER_SIZE;
    const [left, top] = boxes.length === 0 ? [-width / 2, -height / 2] : nextMediaTopLeft(boxes);
    // Initially use engine placeholder dimensions for auto-sized items (images 300×300, videos 400×300), anchoring their top-left corners.
    const created = sized ? { width, height } : { width: schema.type === 'video' ? 400 : 300, height: 300 };

    boxes.push({ left, top, right: left + width, bottom: top + height });
    positionById.set(schema.id, [left + created.width / 2, top + created.height / 2]);
    if (!sized) {
      anchors.set(schema.id, { left, top, ...created });
    }
  }
  if (anchors.size > 0) {
    keepMediaTopLeft(artis, anchors);
  }
  const placed = list.map(schema => {
    const position = isRecord(schema) && typeof schema.id === 'string' ? positionById.get(schema.id) : undefined;

    return position && isRecord(schema) && isRecord(schema.property) ? { ...schema, property: { ...schema.property, position } } : schema;
  });

  return { ...args, schemas: Array.isArray(source) ? placed : placed[0] };
}

/**
 * Read the runtime animation subcomposition layer tree: locate its VFXItem using subCompositionItemId, enumerate getDescendants(),
 * reconstruct the hierarchy from VFXItem parent/children relations instead of flattening, and read runtime visibility directly
 * without depending on cached effectsScene snapshots.
 */
function buildEffectsLayerTree (artis: Artis, rootId: string): LayerNode[] {
  const item = artis.element.get(rootId);

  if (!isEffectsItem(item) || !item.subCompositionItemId) {
    return [];
  }
  const compositionVfx = artis.item.findPlayerItemById(item.subCompositionItemId);
  // compositionVfx is the subcomposition node, but its .composition points to the main canvas composition and .items returns
  // all canvas items. The subcomposition content is actually all descendants of this node; use getDescendants for the flat set,
  // then reconstruct parent/children relations to list only the current animation's children and their hierarchy.
  const layers = compositionVfx ? compositionVfx.getDescendants() : [];

  if (layers.length === 0) {
    return [];
  }
  // instanceId set for subcomposition layers, distinguishing parents inside the subcomposition from its owner.
  const layerIds = new Set(layers.map(layer => layer.getInstanceId()));
  const visited = new Set<string>();
  const buildNode = (layer: (typeof layers)[number], depth: number): LayerNode => {
    visited.add(layer.getInstanceId());
    const children: LayerNode[] = [];

    if (depth < LAYER_TREE_MAX_DEPTH) {
      for (const child of layer.children) {
        const childId = child.getInstanceId();

        if (!layerIds.has(childId) || visited.has(childId)) {
          continue;
        }
        children.push(buildNode(child, depth + 1));
      }
    }

    return {
      id: layer.getInstanceId(),
      name: layer.name ?? '',
      type: ArtisItemType.EFFECTS,
      visible: layer.isVisible,
      source: 'effects',
      effectRootId: rootId,
      children,
    };
  };
  // Root nodes have parents outside the subcomposition (the subcomposition owner or no parent).
  const nodes: LayerNode[] = [];

  for (const layer of layers) {
    const parent = layer.parent;

    if (parent && layerIds.has(parent.getInstanceId())) {
      continue;
    }
    if (visited.has(layer.getInstanceId())) {
      continue;
    }
    nodes.push(buildNode(layer, 0));
  }

  return nodes;
}

function projectEffectsRuntimeLayers (artis: Artis, rootId: string): CanvasElement[] {
  const result: CanvasElement[] = [];
  const visit = (nodes: LayerNode[], parentId: string): void => {
    for (const [zIndex, node] of nodes.entries()) {
      if (result.length >= 100) {
        return;
      }
      result.push({
        id: node.id, type: node.type, name: node.name, parentId, childrenIds: node.children.map(child => child.id),
        visible: node.visible, locked: true, zIndex, properties: {}, omitted: ['bounds:runtime-unavailable'],
        runtime: { source: 'effects', runtimeId: node.id, effectRootId: rootId, visible: node.visible, editable: false, persistent: false },
      });
      visit(node.children, node.id);
    }
  };

  visit(buildEffectsLayerTree(artis, rootId), rootId);

  return result;
}

function executeScreenshot (artis: Artis | undefined, itemId: string, time?: number): Promise<string | undefined> {
  if (!artis) {
    return Promise.resolve(undefined);
  }

  return artis.screenshot.generateByItemIds(itemId, { time: time ?? 0 });
}

export type ArtisCanvasStatus = 'initializing' | 'ready' | 'unavailable'

export type ArtisCanvasBridgeState = {
  autoLayout: () => void;
  autoLayoutSelection: () => void;
  bridge?: CanvasBridge;
  canRedo: boolean;
  canUndo: boolean;
  canvasRef: RefObject<HTMLDivElement | null>;
  /** Card interaction mode for the current window, separate from file editing and save state. */
  cardInteractionItemId?: string;
  exitCardInteraction: () => void;
  captureForRun: () => Promise<CanvasRunCapture>;
  captureForProposal: () => Promise<CanvasProposalCapture>;
  beginProposal?: () => Promise<void>;
  finishProposal?: () => Promise<void>;
  collaboration?: ConnectionState;
  dataVersion: number;
  error?: string;
  fitAll: () => void;
  fitSelected: () => void;
  locateItems: (itemIds: string[]) => boolean;
  flushCanvasSave: () => Promise<void>;
  markProposalCommitted: (capture: CanvasProposalCapture) => Promise<void>;
  reconcileProposalConflict: () => Promise<boolean>;
  lastDelta?: CanvasDelta;
  redo: () => void;
  retrySave: () => Promise<void>;
  saveStatus: CanvasSaveStatus;
  setSelection: (itemIds: string[]) => void;
  setZoom: (zoom: number) => void;
  snapshot?: CanvasSnapshot;
  status: ArtisCanvasStatus;
  undo: () => void;
  zoom: number;
  zoomBy: (delta: number) => void;

  selectedIds: string[];
  selectedItemSchemas: ItemSchema[];
  richTextRuns?: RichTextOptions[];
  hasRichTextSelection?: boolean;
  richTextUnderlineFollowsFont?: boolean;
  selectionBox: Box2 | undefined;
  selectionViewBox: Box2 | undefined;
  cropBox: CropBox | undefined;
  expandBox: ExpandBox | undefined;
  imageExpandModels: MediaModelDescriptor[];
  imageExpandModelsReady: boolean;
  imageExpandUnavailableMessage?: string;
  imageExpandStatus: 'idle' | 'preparing' | 'running' | 'success' | 'error' | 'cancelled';
  imageExpandMessage?: string;
  imageExpandProgress?: ImageExpandProgress;
  imageExpandRetryAvailable: boolean;
  currentStateId: StateId;
  itemCreateType: ItemCreateType | undefined;
  viewTranslation: [number, number];

  setMoveTool: () => void;
  startImageCrop: (itemId: string) => void;
  cancelImageCrop: () => void;
  configureImageCrop: (box: CropBox, lockAspectRatio: boolean) => void;
  applyImageCrop: (itemId: string) => void;
  startImageExpand: (itemId: string) => void;
  cancelImageExpand: () => void;
  retryImageExpand: () => void;
  configureImageExpand: (box: ExpandBox, lockAspectRatio: boolean) => void;
  applyImageExpand: (itemId: string, prompt: string) => void;
  setHandTool: () => void;
  getCanvasExportService: () => CanvasExportService | undefined;
  startCreate: (type: ItemCreateType) => void;
  importAsset: (input: AssetImportCommandInput) => void;
  attachProjectFile: (asset: AssetAttachment, itemId: string) => Promise<void>;
  annotationSurfaces: AnnotationSurfaceRegistry;
  annotationScene: () => ReturnType<typeof annotationScene>;
  panBy: (x: number, y: number) => void;
  hitTest: (x: number, y: number) => string[];
  duplicate: (itemIds: string[], offset?: [number, number]) => void;
  deleteSelection: () => void;
  reorder: (type: ReorderType) => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  alignSelection: (type: AlignType) => void;
  distributeSelection: (type: DistributeType) => void;

  /** Batch-update text properties through `item.updateProperty`, with undo/redo support. */
  updateTextProperty: (itemId: string, property: Record<string, unknown>) => void;
  /** Dispatch `item.setFontFamily` with the family + URL pair required for custom font loading. */
  setFontFamily: (itemId: string, fontFamily: string, fontURL?: string) => void;
  /** Capture one item and return a PNG data URL; resolve to undefined for an empty item. */
  screenshotItem: (itemId: string, time?: number) => Promise<string | undefined>;
  /** Capture the entire canvas or specified Store items at the current time for Agent visual inspection. */
  renderCanvas: (itemIds?: string[], time?: number) => Promise<string | undefined>;
  /** Open the inline text editing Gizmo. */
  openTextGizmo: (itemId: string) => void;
  canvasBackground: CanvasBackground;
  /** Set the current window's canvas background without changing the work or collaboration state. */
  setCanvasBackground: (background: CanvasBackground) => void;
  /** Switch artboard layout mode auto / free through `frame.layoutMode`, with undo/redo support. */
  setFrameLayoutMode: (itemId: string, mode: 'auto' | 'free') => void;
  /** Update general item properties through `item.updateProperty`, for use outside the text toolbar. */
  updateItemProperty: (itemId: string, property: Record<string, unknown>) => void;
  /** Build a visible child tree for the selected container (group / artboard / animation) for the left hierarchy panel. */
  getLayerTree: (rootId: string) => LayerNode[];
  /** Toggle child visibility: groups/artboards use undoable commands; animation subcomposition layers toggle runtime state within the session. */
  toggleLayerVisible: (node: LayerNode, visible: boolean) => void;
  /** Clear canvas preselection highlights on pointer entry into the hierarchy panel to avoid highlighting items beneath it. */
  clearHover: () => void;
  /** Draw a Store item's preselection box through Artis. */
  setHoverItem: (itemId: string) => boolean;
  /** Draw a runtime-only animation subcomposition node's preselection box through Artis. */
  setHoverRuntimeItem: (runtimeId?: string) => boolean;
  /** Clear the preselection drawing target set by the hierarchy panel. */
  clearHoverItem: () => void;
  /** Clear the current selection at once and restore the single snapshot from before the current tool was entered. */
  cancelCurrentInteraction: () => boolean;
}

const ALLOWED_RESOURCE_DOMAINS = ['mdn.alipayobjects.com', 'gw.alipayobjects.com'];

function copyItems (items: ItemSchema[]): ItemSchema[] {
  return JSON.parse(JSON.stringify(items)) as ItemSchema[];
}

function sameInteractionState (left: CanvasInteractionState, right: CanvasInteractionState): boolean {
  return left.stateId === right.stateId && left.itemCreateType === right.itemCreateType;
}

export interface CanvasContribution {
  connect(host: {
    artis(): Artis | undefined;
    selection(): string[];
    locked(): boolean;
    flush(): Promise<void>;
    annotations(itemId: string): import('@galacean/artis-app-client/renderer').ViewerAnnotations;
  }): {
    persistent(item: ItemSchema): boolean;
    load(items: ItemSchema[], signal: AbortSignal): Promise<void>;
    types: import('@galacean/artis').CardTypeConfig[];
    dispose(): void;
  };
}

const noContributions: readonly CanvasContribution[] = [];

export function useArtisCanvasBridge (projectId: string, conversationId: string, initialCanvas: CanvasDocumentResponse<ItemSchema>, keyboardLocked = false, projectGone = false, contributions: readonly CanvasContribution[] = noContributions, mountPackage?: import('../code-workspace/use-package-cards').MountPackage): ArtisCanvasBridgeState {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [annotationSurfaces] = useState(() => new AnnotationSurfaceRegistry());
  const [canvasBackground, setCanvasBackground] = useState<CanvasBackground>({ type: 'theme' });
  const canvasBackgroundRef = useRef(canvasBackground);
  const artisRef = useRef<Artis | undefined>(undefined);
  const keyboardLockedRef = useRef(keyboardLocked);
  const conversationIdRef = useRef(conversationId);
  const selectedIdsRef = useRef<string[]>([]);
  const cropSourceIdRef = useRef<string | undefined>(undefined);
  const expandSourceIdRef = useRef<string | undefined>(undefined);
  const expandControllerRef = useRef<CanvasImageExpandController | undefined>(undefined);
  const interactionStateRef = useRef<CanvasInteractionState>({ stateId: DEFAULT_STATE_ID });
  /** Keep only one snapshot from before tool entry so Esc cannot replay tool states one layer at a time. */
  const pendingStateSnapshotRef = useRef<CanvasInteractionState | undefined>(undefined);
  const suppressInteractionTrackingRef = useRef(false);
  const syncSelectionRef = useRef<() => void>(() => undefined);
  const flushRef = useRef<() => Promise<void>>(async () => undefined);
  const captureRef = useRef<() => Promise<CanvasRunCapture>>(async () => {
    throw new Error('Canvas is not ready.');
  });
  const proposalCaptureRef = useRef<() => Promise<CanvasProposalCapture>>(async () => {
    throw new Error('Canvas is not ready.');
  });
  const proposalCommittedRef = useRef<(capture: CanvasProposalCapture) => Promise<void>>(async () => undefined);
  const proposalConflictRef = useRef<() => Promise<boolean>>(async () => false);
  const exportServiceRef = useRef<CanvasExportService | undefined>(undefined);
  const mediaClientRef = useRef<AppClient | undefined>(undefined);
  const projectGoneRef = useRef(projectGone);
  const saveSessionRef = useRef<WorkspaceCanvasSession | undefined>(undefined);
  const [collaboration, setCollaboration] = useState<ConnectionState>();
  const [bridge, setBridge] = useState<CanvasBridge>();
  const [snapshot, setSnapshot] = useState<CanvasSnapshot>();
  const [lastDelta, setLastDelta] = useState<CanvasDelta>();
  const [status, setStatus] = useState<ArtisCanvasStatus>('initializing');
  const [saveStatus, setSaveStatus] = useState<CanvasSaveStatus>('loading');

  const [error, setError] = useDisplayMessage();
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [zoom, setZoomState] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [cardInteractionItemId, setCardInteractionItemId] = useState<string>();
  const [selectedItemSchemas, setSelectedItemSchemas] = useState<ItemSchema[]>([]);
  const [richTextSelection, setRichTextSelection] = useState<RichTextSelectionState>();
  const [selectionBox, setSelectionBox] = useState<Box2 | undefined>(undefined);
  const [selectionViewBox, setSelectionViewBox] = useState<Box2 | undefined>(undefined);
  const [cropBox, setCropBox] = useState<CropBox | undefined>(undefined);
  const [expandBox, setExpandBox] = useState<ExpandBox | undefined>(undefined);
  const [imageExpandModels, setImageExpandModels] = useState<MediaModelDescriptor[]>([]);
  const [imageExpandModelsReady, setImageExpandModelsReady] = useState(false);
  const [imageExpandUnavailableMessage, setImageExpandUnavailableMessage] = useState<DisplayMessage>();
  const [imageExpandState, setImageExpandState] = useState<ImageExpandState>({ status: 'idle', retryAvailable: false });
  const { status: imageExpandStatus, message: imageExpandMessage, progress: imageExpandProgress, retryAvailable: imageExpandRetryAvailable } = imageExpandState;
  const [currentStateId, setCurrentStateId] = useState<StateId>(DEFAULT_STATE_ID);
  const [itemCreateType, setItemCreateType] = useState<ItemCreateType | undefined>(undefined);
  const [viewTranslation, setViewTranslation] = useState<[number, number]>([0, 0]);

  keyboardLockedRef.current = keyboardLocked || projectGone;
  projectGoneRef.current = projectGone;
  conversationIdRef.current = conversationId;

  /** Invalidate every in-flight expansion stage before leaving its interaction. */
  const invalidateImageExpandOperation = (): string | undefined => {
    const taskId = expandControllerRef.current?.invalidate();

    expandSourceIdRef.current = undefined;
    setExpandBox(undefined);

    return taskId;
  };

  useEffect(() => {
    if (!projectGone) {
      return;
    }
    invalidateImageExpandOperation();
    expandControllerRef.current?.dispose();
    saveSessionRef.current?.dispose();
  }, [projectGone]);

  useEffect(() => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    if (keyboardLocked) {
      artis.keybinding.pauseAll();
    } else {
      artis.keybinding.resumeAll();
    }
  }, [keyboardLocked]);

  useEffect(() => {
    const container = canvasRef.current;

    if (!container) {
      return;
    }
    let disposed = false;
    let unsubscribeTheme: (() => void) | undefined;
    const controller = new AbortController();
    const annotations = (id: string) => annotationSurfaces.forItem(id, t('chat:mark.tool'));
    const extensions = contributions.map(plugin => plugin.connect({
      annotations,
      artis: () => artisRef.current, selection: () => selectedIdsRef.current,
      locked: () => keyboardLockedRef.current, flush: () => flushRef.current(),
    }));
    const loadCards = async (items: ItemSchema[]) => {
      await Promise.all(extensions.map(extension => extension.load(items, controller.signal)));
    };
    let unsubscribeBridge: (() => void) | undefined;
    let unsubscribeArtis: (() => void) | undefined;
    let bridgeInstance: CanvasBridge | undefined;
    let artisInstance: Artis | undefined;
    const client = new AppClient(undefined, projectId);

    mediaClientRef.current = client;

    setImageExpandModels([]);
    setImageExpandModelsReady(false);
    setImageExpandUnavailableMessage(undefined);
    void client.getMediaModels().then(response => {
      if (!disposed) {
        setImageExpandModels(expandModelDescriptors(response.models));
        setImageExpandUnavailableMessage({ render: () => expandModelAvailabilityMessage(response.models) });
        setImageExpandModelsReady(true);
      }
    }).catch(() => {
      if (!disposed) {
        setImageExpandModels([]);
        setImageExpandUnavailableMessage(localizedMessage('canvas:useArtisCanvasBridge.unableToReadMediaModelConfigurationCheck'));
        setImageExpandModelsReady(true);
      }
    });
    const exportItems = (): ItemSchema[] => {
      if (!artisInstance) {
        throw new Error('Canvas is not ready.');
      }

      return copyItems(artisInstance.element.getSchemas().filter(item => extensions.every(extension => extension.persistent(item))));
    };
    const saveOptions: CanvasSessionOptions = {
      projectId, client, getItems: exportItems,
      getSnapshot: () => {
        if (!bridgeInstance) {
          throw new Error('Canvas is not ready.');
        }

        return bridgeInstance.getSnapshot();
      },
      onStatus: setSaveStatus, onError: setError, onSnapshot: setSnapshot,
    };
    const saveSession = new WorkspaceCanvasSession({
      ...saveOptions,
      url: client.workspaceSyncURL(projectId),
      onConnection: setCollaboration,
      onHistory: () => {
        const current = saveSessionRef.current;

        if (!disposed && current) {
          setCanUndo(current.canUndo()); setCanRedo(current.canRedo());
        }
      },
      beforeProject: loadCards,
    });

    saveSessionRef.current = saveSession;
    const flushLatest = (): Promise<void> => saveSession.flush();
    const expandController = new CanvasImageExpandController({
      projectId,
      getClient: () => client,
      getSource: itemId => artisInstance?.operations.getItemSchema(itemId),
      getSourceId: () => expandSourceIdRef.current,
      canEdit: () => !disposed && artisInstance !== undefined && !keyboardLockedRef.current,
      importAsset: input => {
        if (!artisInstance) {
          throw new Error('Canvas is not ready.');
        }

        return artisInstance.command.execute('asset.import', input);
      },
      exitTool: () => { artisInstance?.command.execute('state.move', {}); },
      flush: flushLatest,
      onChange: state => { if (!disposed) { setImageExpandState(state); } },
    });

    expandControllerRef.current = expandController;
    setImageExpandState(expandController.snapshot);
    const onCollaborationGesture = (): void => {
      queueMicrotask(() => saveSession.finishGesture());
    };
    const onCollaborationKey = (event: KeyboardEvent): void => {
      if (keyboardLockedRef.current || (event.target as HTMLElement)?.closest('input, textarea, [contenteditable="true"]')) {return;}
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault(); event.stopImmediatePropagation();
        if (event.shiftKey) {saveSession.redo();} else {saveSession.undo();}
      }
    };

    // Install before Artis' own shortcuts so only one history system handles undo.
    window.addEventListener('pointerup', onCollaborationGesture, true);
    window.addEventListener('keydown', onCollaborationKey, true);

    const start = async (): Promise<void> => {
      await new Promise<void>(resolve => {
        let settled = false;
        const finish = (): void => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(fallback);
          resolve();
        };
        const fallback = setTimeout(finish, 100);

        requestAnimationFrame(finish);
      });
      if (disposed || projectGoneRef.current || container.clientWidth < 1 || container.clientHeight < 1) {
        return;
      }
      try {
        const assetImportProvider = {
          async uploadAsset ({ file, signal }: { kind: string; file: File; signal: AbortSignal }): Promise<{ url: string }> {
            const result = await client.uploadProjectBinaryAsset(projectId, file, signal);

            return { url: result.asset.path };
          },
          async prepareEffect ({ file }: { file: File; signal: AbortSignal }): Promise<{ file: File; size?: { width: number; height: number }; warnings?: string[] }> {
            let size: { width: number; height: number } | undefined;

            try {
              const preview = parseGePreviewSize(JSON.parse(await file.text()));

              if (preview !== null && preview.width > 0 && preview.height > 0) {
                size = preview;
              }
            } catch {
              // Non-JSON or missing structure: fall back to canvas placeholder dimensions.
            }

            return { file, size, warnings: [] };
          },
        };

        await loadCards(initialCanvas.items);
        if (disposed) { return; }
        artisInstance = new Artis(container, {
          resourceResolver: reference => projectAssetURL(projectId, reference) ?? reference,
          enableHistory: false,
          assetImportProvider,
          cardFocusShiftParam: { left: 0, right: 0, top: 0, bottom: 0, scale: 1.1 },
          background: canvasBackgroundConfig(getTheme(), canvasBackgroundRef.current),
          gizmoConfigs: canvasGizmoConfigs(getTheme()),
          preferences: {
            item: {
              frame: {
                layoutPadding: 100,
                layoutGap: 20,
                defaultWidth: 1024,
                defaultHeight: 1024,
                // Free layout uses an almost-white light gray background, subtly contrasting with the white canvas without distracting from content.
                freeLayoutBackgroundColor: [0.94, 0.94, 0.94, 1],
                // Auto layout retains the engine's default medium gray to distinguish it from light-gray free layout.
                autoLayoutBackgroundColor: [0.7, 0.7, 0.7, 1],
              },
              card: { backgroundColor: [0.6, 0.6, 0.6, 0.12] },
            },
          },
        });
        for (const extension of extensions) {
          if (artisInstance.operations.registerCardTypes(extension.types) !== extension.types.length) {
            throw new Error('Unable to register canvas card types.');
          }
        }
        artisInstance.operations.registerCardTypes([
          workspaceCardType(projectId, 'artis.workspace', annotations, mountPackage),
          workspaceCardType(projectId, PROJECT_FILE_CARD, annotations, mountPackage),
        ]);
        await artisInstance.run({ items: initialCanvas.items });
        if (disposed) {
          artisInstance.dispose();

 return;
        }
        // Default to Fit canvas after refresh: fit the viewport to all items instead of resetting zoom to 100%.
        artisInstance.command.execute('viewport.fitToItems', { itemIds: [] });
        const onDataChange = (): void => {
          syncSelection();
          setDataVersion(version => version + 1);
        };

        setZoomState(artisInstance.view.zoom);
        const syncRichTextRuns = (): void => {
          if (disposed || !artisInstance) {
            return;
          }
          const next = readRichTextSelectionState(artisInstance, selectedIdsRef.current);

          setRichTextSelection(prev => isSameRichTextSelection(prev, next) ? prev : next);
        };
        const syncSelection = (): void => {
          if (disposed || !artisInstance) {
            return;
          }
          const rawIds = artisInstance.operations.getActiveItemIds();
          // During deletion or asynchronous resource disposal, Player selection events can arrive before Artis Store
          // settles. Bounds and toolbars accept only IDs with existing schemas, preventing stale
          // runtime selections from causing coordinate errors or reading undefined.type.
          const schemasById = new Map(
            artisInstance.operations.getItemSchemas(rawIds)
              .filter(schema => schema.id !== undefined)
              .map(schema => [schema.id!, schema]),
          );
          const ids = rawIds.filter(id => schemasById.has(id));

          selectedIdsRef.current = ids;
          setSelectedIds(ids);
          syncRichTextRuns();
          if (ids.length > 0) {
            setSelectedItemSchemas(ids.flatMap(id => {
              const schema = schemasById.get(id);

              return schema ? [schema] : [];
            }));
            setSelectionBox(artisInstance.operations.getUnionPixelBox(ids));
            setSelectionViewBox(artisInstance.operations.getUnionViewBox(ids));
          } else {
            setSelectedItemSchemas([]);
            setSelectionBox(undefined);
            setSelectionViewBox(undefined);
          }
        };

        syncSelectionRef.current = syncSelection;
        const syncViewport2 = (transform: { zoom: number; translation: [number, number] }): void => {
          if (!disposed) {
            setZoomState(transform.zoom);
            setViewTranslation(transform.translation);
            if (selectedIdsRef.current.length > 0 && artisInstance) {
              setSelectionViewBox(artisInstance.operations.getUnionViewBox(selectedIdsRef.current));
            }
          }
        };
        const onSelectionChange = (ids: string[]): void => {
          if (!disposed) {
            if (cropSourceIdRef.current && (ids.length !== 1 || ids[0] !== cropSourceIdRef.current)) {
              artisInstance?.command.execute('state.move', {});
            }
            if (expandSourceIdRef.current && (ids.length !== 1 || ids[0] !== expandSourceIdRef.current)) {
              artisInstance?.command.execute('state.move', {});
              invalidateImageExpandOperation();
            }
            syncSelection();
          }
        };
        const onStateChange = (_previousState: { id: StateId } | undefined, currentState: { id: StateId }, source: unknown): void => {
          if (disposed) {
            return;
          }
          const sourceWithCreateType = typeof source === 'object' && source !== null
            ? source as { createType?: ItemCreateType }
            : undefined;
          const nextState: CanvasInteractionState = currentState.id === ITEM_CREATE_STATE_ID
            ? { stateId: currentState.id, itemCreateType: sourceWithCreateType?.createType }
            : { stateId: currentState.id };

          if (nextState.stateId === MOVE_STATE_ID) {
            // Discard the previous tool's cancellation snapshot after creation completes or explicitly switching back to selection.
            pendingStateSnapshotRef.current = undefined;
          } else if (!suppressInteractionTrackingRef.current && !sameInteractionState(interactionStateRef.current, nextState)) {
            pendingStateSnapshotRef.current = {
              stateId: interactionStateRef.current.stateId,
              itemCreateType: interactionStateRef.current.itemCreateType,
            };
          }
          interactionStateRef.current = nextState;
          if (currentState.id !== IMAGE_CUT_STATE_ID) {
            cropSourceIdRef.current = undefined;
            setCropBox(undefined);
          }
          if (currentState.id !== IMAGE_EXPAND_STATE_ID) {
            invalidateImageExpandOperation();
          }
          setCurrentStateId(currentState.id);
          setItemCreateType(nextState.itemCreateType);
        };
        const onPropertyChange = (_info: { id: string; propertyKeys: string[] }): void => {
          if (disposed || !artisInstance) {
            return;
          }
          syncSelection();
        };

        syncSelection();
        interactionStateRef.current = { stateId: artisInstance.states.activeState.id };
        setCurrentStateId(artisInstance.states.activeState.id);
        artisInstance.on('view.transform', syncViewport2);
        artisInstance.on('scene.datachange', onDataChange);
        artisInstance.on('selection.change', onSelectionChange);
        artisInstance.on('state.change', onStateChange);
        artisInstance.on('item.propertychange', onPropertyChange);
        const stopRichTextSelection = bindRichTextSelectionEvents(artisInstance, syncRichTextRuns);

        setCardInteractionItemId(artisInstance.htmlCard.interactionItemId);
        const stopCardInteraction = artisInstance.htmlCard.onInteractionChange(setCardInteractionItemId);
        const onCropChange = (): void => {
          const box = artisInstance?.operations.getCutBox();

          if (box) {
            setCropBox({ x: box.min.x, y: box.min.y, width: box.max.x - box.min.x, height: box.max.y - box.min.y });
          }
        };

        artisInstance.on('image-cut.change', onCropChange);
        const onExpandChange = (): void => {
          const lockedBox = expandController.lockedBox;

          if (lockedBox) {
            artisInstance?.gizmoManager.get('image-expand')?.setExpandBox(new Box2(
              new Vector2(lockedBox.x, lockedBox.y),
              new Vector2(lockedBox.x + lockedBox.width, lockedBox.y + lockedBox.height),
            ));
            setExpandBox(lockedBox);

            return;
          }
          const box = artisInstance?.operations.getExpandBox();

          if (box) {
            setExpandBox({ x: box.min.x, y: box.min.y, width: box.max.x - box.min.x, height: box.max.y - box.min.y });
          }
        };

        artisInstance.on('image-expand.change', onExpandChange);
        unsubscribeArtis = () => {
          stopCardInteraction();
          stopRichTextSelection();
          artisInstance?.off('view.transform', syncViewport2);
          artisInstance?.off('scene.datachange', onDataChange);
          artisInstance?.off('selection.change', onSelectionChange);
          artisInstance?.off('state.change', onStateChange);
          artisInstance?.off('item.propertychange', onPropertyChange);
          artisInstance?.off('image-cut.change', onCropChange);
          artisInstance?.off('image-expand.change', onExpandChange);
        };
        artisRef.current = artisInstance;
        unsubscribeTheme = bindCanvasTheme(artisInstance, () => canvasBackgroundRef.current);
        if (keyboardLockedRef.current) {
          artisInstance.keybinding.pauseAll();
        }
        bridgeInstance = createArtisCanvasBridge(artisInstance, {
          allowedResourceDomains: ALLOWED_RESOURCE_DOMAINS,
          resolveProjectAssetURL: relativePath => projectAssetURL(projectId, relativePath),
          readRuntimeLayers: effectRootId => projectEffectsRuntimeLayers(artisInstance!, effectRootId),
          prepareCommandArgs: (commandId, args) => {
            if (commandId === 'item.create') {
              return placeUnpositionedMedia(artisInstance!, args);
            }
            if (commandId !== 'viewport.fitToBox' || args.box === undefined) {
              return args;
            }
            const box = args.box as Record<string, unknown>;
            const { x, y, width, height } = box;

            if (![x, y, width, height].every(value => typeof value === 'number' && Number.isFinite(value)) || (width as number) <= 0 || (height as number) <= 0) {
              throw new Error('viewport.fitToBox requires a finite positive box.');
            }

            return { ...args, box: new Box2(new Vector2(x as number, y as number), new Vector2((x as number) + (width as number), (y as number) + (height as number))) };
          },
        });
        unsubscribeBridge = bridgeInstance.subscribe(delta => {
          setLastDelta(delta);
        });
        await saveSession.attach(artisInstance, container);
        if (import.meta.env.DEV) {Object.assign(window, { __ARTIS_WORKSPACE__: { artis: artisInstance, session: saveSession, bridge: bridgeInstance } });}
        const initialItems = exportItems();
        const initialSnapshot = await bridgeInstance.getSnapshotFromSchemas(initialItems);

        if (disposed) {
          return;
        }
        setSnapshot(initialSnapshot);
        setBridge(bridgeInstance);
        setStatus('ready');
        flushRef.current = flushLatest;
        captureRef.current = () => saveSession.captureForRun();
        proposalCaptureRef.current = () => saveSession.captureForProposal();
        proposalCommittedRef.current = capture => saveSession.markProposalCommitted(capture);
        proposalConflictRef.current = () => saveSession.reconcileProposalConflict();
        exportServiceRef.current = new CanvasExportService(artisInstance);
      } catch (caught) {
        if (!disposed) {
          setError(caught instanceof Error ? caught : `${productConfig.brand.name} canvas could not start.`); setStatus('unavailable'); setSaveStatus('failed');
        }
      }
    };

    void start();

    return () => {
      disposed = true;
      unsubscribeTheme?.();
      window.removeEventListener('pointerup', onCollaborationGesture, true);
      window.removeEventListener('keydown', onCollaborationKey, true);
      controller.abort();
      for (const extension of extensions) { extension.dispose(); }
      annotationSurfaces.clear();
      invalidateImageExpandOperation();
      expandController.dispose();
      if (expandControllerRef.current === expandController) {
        expandControllerRef.current = undefined;
      }
      saveSession.dispose();
      if (saveSessionRef.current === saveSession) {
        saveSessionRef.current = undefined;
      }
      unsubscribeBridge?.();
      unsubscribeArtis?.();
      bridgeInstance?.dispose();
      exportServiceRef.current?.dispose();
      artisInstance?.dispose();
      artisRef.current = undefined;
      setCardInteractionItemId(undefined);
      flushRef.current = async () => undefined;
      proposalCaptureRef.current = async () => {
        throw new Error('Canvas is not ready.');
      };
      proposalCommittedRef.current = async () => undefined;
      exportServiceRef.current = undefined;
      mediaClientRef.current = undefined;
      pendingStateSnapshotRef.current = undefined;
      interactionStateRef.current = { stateId: DEFAULT_STATE_ID };
      syncSelectionRef.current = () => undefined;
    };
  }, [projectId, initialCanvas, contributions, mountPackage, annotationSurfaces]);

  const withUnlockedArtis = (action: (artis: Artis) => void): void => {
    const artis = artisRef.current;

    if (artis && !keyboardLockedRef.current) {
      action(artis);
    }
  };

  const cancelCurrentInteraction = (): boolean => {
    const artis = artisRef.current;

    if (!artis || keyboardLockedRef.current) {
      return false;
    }
    let handled = artis.htmlCard.exitInteraction();
    const hasImageExpandOperation = expandControllerRef.current?.active || expandSourceIdRef.current !== undefined;

    if (hasImageExpandOperation) {
      expandControllerRef.current?.cancel();
      invalidateImageExpandOperation();
      handled = true;
    }
    // Clear the selection and restore tool state on the same Escape, without stepping back through layers.
    // Cancel the whole selection at once, without retaining previously clicked items.
    if (selectedIdsRef.current.length > 0) {
      suppressInteractionTrackingRef.current = true;
      try {
        artis.command.execute('selection.set', { newSelectedIds: [] });
        syncSelectionRef.current();
        handled = true;
      } finally {
        suppressInteractionTrackingRef.current = false;
      }
    }
    const snapshot = pendingStateSnapshotRef.current;

    if (!snapshot) {
      if (interactionStateRef.current.stateId === MOVE_STATE_ID) {
        return handled;
      }
      suppressInteractionTrackingRef.current = true;
      try {
        artis.command.execute('state.move', {});
        interactionStateRef.current = { stateId: MOVE_STATE_ID };

        return true;
      } finally {
        suppressInteractionTrackingRef.current = false;
      }
    }
    pendingStateSnapshotRef.current = undefined;
    suppressInteractionTrackingRef.current = true;
    try {
      if (snapshot.stateId === MOVE_STATE_ID) {
        artis.command.execute('state.move', {});
      } else if (snapshot.stateId === HAND_STATE_ID) {
        artis.command.execute('state.hand', {});
      } else if (snapshot.stateId === ITEM_CREATE_STATE_ID) {
        artis.command.execute('state.itemCreate', { createType: snapshot.itemCreateType ?? ItemCreateType.FRAME });
      } else {
        // Custom States can reuse this cancellation entry point; StateManager handles their lifecycle transitions.
        artis.states.activate(snapshot.stateId);
      }
      interactionStateRef.current = {
        stateId: snapshot.stateId,
        ...(snapshot.stateId === ITEM_CREATE_STATE_ID ? { itemCreateType: snapshot.itemCreateType } : {}),
      };

      return true;
    } catch {
      pendingStateSnapshotRef.current = snapshot;

      return handled;
    } finally {
      suppressInteractionTrackingRef.current = false;
    }
  };

  return {
    cardInteractionItemId,
    exitCardInteraction: () => {
      artisRef.current?.htmlCard.exitInteraction();
    },
    canvasBackground,
    collaboration,
    beginProposal: async () => { await saveSessionRef.current?.beginProposal(); },
    finishProposal: async () => { await saveSessionRef.current?.finishProposal(); },
    autoLayout: () => {
      withUnlockedArtis(artis => {
        artis.command.execute('page.autoLayout', { param: { mode: GlobalLayoutMode.ADAPTIVE, gap: 20, focus: true, padding: { left: 200, right: 40, top: 40, bottom: 40 } } });
      });
    },
    autoLayoutSelection: () => {
      withUnlockedArtis(artis => {
        const ids = artis.operations.getActiveItemIds();

        // For multiple selections, lay out only selected top-level items.
        if (ids.length > 1) {
          artis.command.execute('page.autoLayout', { param: { ids, mode: GlobalLayoutMode.ADAPTIVE, focus: false } });

          return;
        }
        // For a single selected group, intelligently arrange its direct children locally.
        if (ids.length === 1) {
          const schema = artis.operations.getItemSchema(ids[0]);

          if (schema?.type === ArtisItemType.GROUP) {
            artis.command.execute('page.autoLayout', { param: { parentId: ids[0], mode: GlobalLayoutMode.ADAPTIVE, focus: false } });
          }
        }
      });
    },
    alignSelection: type => {
      withUnlockedArtis(artis => {
        const ids = artis.operations.getActiveItemIds();

        if (ids.length >= 2) {
          artis.command.execute('item.align', { alignType: type, itemIds: ids });
        }
      });
    },
    bridge, canRedo, canUndo, canvasRef, dataVersion,
    captureForRun: () => captureRef.current(),
    captureForProposal: () => proposalCaptureRef.current(),
    currentStateId,
    deleteSelection: () => {
      withUnlockedArtis(artis => {
        const ids = artis.operations.getActiveItemIds();

        if (ids.length) {
          artis.command.execute('item.delete', { itemIds: ids });
        }
      });
    },
    distributeSelection: type => {
      withUnlockedArtis(artis => {
        const ids = artis.operations.getActiveItemIds();

        if (ids.length >= 3) {
          artis.command.execute('item.distribute', { distributeType: type, itemIds: ids });
        }
      });
    },
    duplicate: (itemIds, offset) => {
      withUnlockedArtis(artis => {
        if (itemIds.length === 0) {
          return;
        }
        artis.command.execute('item.duplicate', {
          itemIds,
          placement: { type: 'offset', delta: offset ?? [200, 200] },
          selectCreated: true,
        });
      });
    },
    error,
    getCanvasExportService: () => exportServiceRef.current,
    fitAll: () => {
      withUnlockedArtis(artis => {
        artis.command.execute('viewport.fitToItems', { itemIds: [] });
      });
    },
    fitSelected: () => {
      withUnlockedArtis(artis => {
        artis.command.execute('viewport.fitToItems', { itemIds: artis.operations.getActiveItemIds() });
      });
    },
    locateItems: itemIds => {
      const artis = artisRef.current;

      if (!artis) { return false; }
      const existing = itemIds.filter(id => artis.operations.getItemSchema(id) !== undefined);

      if (existing.length === 0) { return false; }
      artis.command.execute('selection.set', { newSelectedIds: existing });
      artis.command.execute('viewport.fitToItems', { itemIds: existing });

      return true;
    },
    flushCanvasSave: () => flushRef.current(),
    lastDelta,
    groupSelection: () => {
      withUnlockedArtis(artis => {
        const ids = artis.operations.getActiveItemIds();

        if (ids.length < 2) {
          return;
        }
        const group = artis.command.execute('item.group', { childrenIds: ids });

        if (group.groupId) {
          artis.command.execute('selection.set', { newSelectedIds: [group.groupId] });
        }
      });
    },
    annotationSurfaces,
    annotationScene: () => annotationScene(artisRef.current),
    panBy: (x, y) => artisRef.current?.view.pan(new Vector2(x, y)),
    hitTest: (x, y) => artisRef.current?.operations.hitTest(x, y) ?? [],
    importAsset: input => {
      withUnlockedArtis(artis => {
        artis.command.execute('asset.import', input);
      });
    },
    attachProjectFile: async (asset, itemId) => {
      const artis = artisRef.current;

      if (!artis || keyboardLockedRef.current) { throw new LocalizedError('app:files.canvasUnavailable'); }
      if (!artis.element.getSchemas().some(item => item.id === itemId)) {
        const boxes = readTopLevelBoxes(artis);
        const point = boxes.length ? nextMediaTopLeft(boxes) : [0, 0];

        await artis.command.execute('item.create', { schemas: projectFileSchema(asset, itemId, [point[0] + 240, point[1] + 160]) }).completion;
      }
      await flushRef.current();
      artis.command.execute('selection.set', { newSelectedIds: [itemId] });
      artis.command.execute('viewport.fitToItems', { itemIds: [itemId] });
    },
    itemCreateType,
    markProposalCommitted: capture => proposalCommittedRef.current(capture),
    reconcileProposalConflict: () => proposalConflictRef.current(),
    redo: () => {
      withUnlockedArtis(() => {
        saveSessionRef.current?.redo();
      });
    },
    reorder: type => {
      withUnlockedArtis(artis => {
        const ids = artis.operations.getActiveItemIds();

        if (ids.length === 1) {
          artis.command.execute('item.reorder', { itemId: ids[0], reorderType: type });
        }
      });
    },
    retrySave: async () => {
      setError(undefined); await flushRef.current();
    },
    saveStatus,
    selectedIds,
    selectedItemSchemas,
    richTextRuns: richTextSelection?.runs,
    hasRichTextSelection: richTextSelection?.hasRange,
    richTextUnderlineFollowsFont: richTextSelection?.underlineFollowsFont,
    selectionBox,
    selectionViewBox,
    cropBox,
    expandBox,
    imageExpandModels,
    imageExpandModelsReady,
    imageExpandUnavailableMessage: imageExpandUnavailableMessage && renderMessage(imageExpandUnavailableMessage),
    imageExpandMessage: imageExpandMessage && renderMessage(imageExpandMessage),
    imageExpandProgress,
    imageExpandRetryAvailable,
    imageExpandStatus,
    setHandTool: () => {
      withUnlockedArtis(artis => {
        artis.command.execute('state.hand', {});
      });
    },
    setMoveTool: () => {
      withUnlockedArtis(artis => {
        artis.command.execute('state.move', {});
      });
    },
    startImageCrop: itemId => {
      withUnlockedArtis(artis => {
        const selected = artis.operations.getActiveItemIds();

        if (selected.length !== 1 || selected[0] !== itemId || artis.operations.getItemSchema(itemId)?.type !== ArtisItemType.SPRITE) {
          return;
        }
        cropSourceIdRef.current = itemId;
        artis.command.execute('state.imageCut', {});
        const box = artis.operations.getCutBox();

        if (box) {
          setCropBox({ x: box.min.x, y: box.min.y, width: box.max.x - box.min.x, height: box.max.y - box.min.y });
        }
      });
    },
    cancelImageCrop: () => {
      withUnlockedArtis(artis => {
        if (artis.states.activeState.id === OfficialStateId.IMAGE_CUT) {
          artis.command.execute('state.move', {});
        }
      });
    },
    configureImageCrop: (box, lockAspectRatio) => {
      withUnlockedArtis(artis => {
        const itemId = cropSourceIdRef.current;

        if (!itemId || artis.states.activeState.id !== OfficialStateId.IMAGE_CUT) {
          return;
        }
        artis.command.execute('imageCut.configure', { itemId, box, lockAspectRatio });
        const current = artis.operations.getCutBox();

        if (current) {
          setCropBox({ x: current.min.x, y: current.min.y, width: current.max.x - current.min.x, height: current.max.y - current.min.y });
        }
      });
    },
    applyImageCrop: itemId => {
      withUnlockedArtis(artis => {
        if (cropSourceIdRef.current !== itemId || artis.states.activeState.id !== OfficialStateId.IMAGE_CUT) {
          return;
        }
        const box = artis.operations.getCutBox();

        if (!box) {
          throw new LocalizedError('canvas:useArtisCanvasBridge.unableToReadCroppingArea');
        }
        const command = artis.command.execute('sprite.createFromCut', {
          sourceItemId: itemId,
          cropBox: { x: box.min.x, y: box.min.y, width: box.max.x - box.min.x, height: box.max.y - box.min.y },
        });

        artis.command.execute('state.move', {});
        const createdId = command.createdId;
        const viewBox = createdId ? artis.operations.getUnionViewBox([createdId]) : undefined;
        const surface = canvasRef.current;

        if (createdId && viewBox && surface && (
          viewBox.min.x < 0 || viewBox.min.y < 0 || viewBox.max.x > surface.clientWidth || viewBox.max.y > surface.clientHeight
        )) {
          artis.command.execute('viewport.fitToItems', { itemIds: [itemId, createdId] });
        }
      });
    },
    startImageExpand: itemId => {
      withUnlockedArtis(artis => {
        const selected = artis.operations.getActiveItemIds();
        const schema = artis.operations.getItemSchema(itemId);

        if (selected.length !== 1 || selected[0] !== itemId || schema?.type !== ArtisItemType.SPRITE || typeof schema.property.image !== 'string' || !schema.property.image) {
          return;
        }
        invalidateImageExpandOperation();
        expandSourceIdRef.current = itemId;
        expandControllerRef.current?.reset(imageExpandModelsReady && imageExpandModels.length === 0 ? imageExpandUnavailableMessage : undefined);
        artis.command.execute('state.imageExpand', {});
        const box = artis.operations.getExpandBox();

        if (box) {
          setExpandBox({ x: box.min.x, y: box.min.y, width: box.max.x - box.min.x, height: box.max.y - box.min.y });
        }
      });
    },
    cancelImageExpand: () => {
      expandControllerRef.current?.cancel();
      invalidateImageExpandOperation();
      withUnlockedArtis(artis => {
        if (artis.states.activeState.id === OfficialStateId.IMAGE_EXPAND) {
          artis.command.execute('state.move', {});
        }
      });
    },
    configureImageExpand: (box, lockAspectRatio) => {
      withUnlockedArtis(artis => {
        const itemId = expandSourceIdRef.current;

        if (!itemId || artis.states.activeState.id !== OfficialStateId.IMAGE_EXPAND) {
          return;
        }
        artis.command.execute('imageExpand.configure', { itemId, box, lockAspectRatio });
        const current = artis.operations.getExpandBox();

        if (current) {
          setExpandBox({ x: current.min.x, y: current.min.y, width: current.max.x - current.min.x, height: current.max.y - current.min.y });
        }
      });
    },
    applyImageExpand: (itemId, prompt) => {
      const artis = artisRef.current;
      const client = mediaClientRef.current;

      if (!artis || !client || keyboardLockedRef.current || expandSourceIdRef.current !== itemId || artis.states.activeState.id !== OfficialStateId.IMAGE_EXPAND) {
        return;
      }
      const source = artis.operations.getItemSchema(itemId);
      const box = artis.operations.getExpandBox();
      const model = imageExpandModels[0];

      if (source?.type !== ArtisItemType.SPRITE || typeof source.property.image !== 'string' || !source.property.image || !box || !model) {
        expandControllerRef.current?.fail(model ? localizedMessage('canvas:canvasImageExpandController.unableToReadOriginalPictureOrEnlarged') : imageExpandUnavailableMessage ?? localizedMessage('canvas:useArtisCanvasBridge.configureCustomImageOrCustomGatewayInpaint'));

        return;
      }
      const normalizedBox: ExpandBox = { x: box.min.x, y: box.min.y, width: box.max.x - box.min.x, height: box.max.y - box.min.y };

      void expandControllerRef.current?.apply(itemId, prompt, normalizedBox, model);
    },
    retryImageExpand: () => { void expandControllerRef.current?.retry(); },
    setSelection: itemIds => {
      withUnlockedArtis(artis => {
        artis.command.execute('selection.set', { newSelectedIds: itemIds });
      });
    },
    setZoom: nextZoom => {
      withUnlockedArtis(artis => {
        artis.command.execute('viewport.zoom', { zoomDelta: nextZoom - artis.view.zoom, center: artis.view.center });
      });
    },
    snapshot, status,
    startCreate: type => {
      withUnlockedArtis(artis => {
        const currentState = interactionStateRef.current;

        if (
          !suppressInteractionTrackingRef.current
          && currentState.stateId === ITEM_CREATE_STATE_ID
          && currentState.itemCreateType !== type
        ) {
          pendingStateSnapshotRef.current = {
            stateId: currentState.stateId,
            itemCreateType: currentState.itemCreateType,
          };
        }
        artis.command.execute('state.itemCreate', { createType: type });
        if (interactionStateRef.current.stateId === ITEM_CREATE_STATE_ID) {
          interactionStateRef.current = { stateId: ITEM_CREATE_STATE_ID, itemCreateType: type };
          setItemCreateType(type);
        }
      });
    },
    undo: () => {
      withUnlockedArtis(() => {
        saveSessionRef.current?.undo();
      });
    },
    ungroupSelection: () => {
      withUnlockedArtis(artis => {
        const ids = artis.operations.getActiveItemIds();

        if (ids.length !== 1) {
          return;
        }
        const childIds = artis.operations.getChildrenIds(ids[0]);

        artis.command.execute('item.ungroup', { groupId: ids[0] });
        artis.command.execute('selection.set', { newSelectedIds: childIds });
      });
    },
    viewTranslation,
    zoom,
    zoomBy: delta => {
      withUnlockedArtis(artis => {
        artis.command.execute('viewport.zoom', { zoomDelta: delta, center: artis.view.center });
      });
    },
    updateTextProperty: (itemId, property) => {
      withUnlockedArtis(artis => {
        applyCanvasTextPropertyUpdate(artis, itemId, property);
      });
    },
    setFontFamily: (itemId, fontFamily, fontURL) => {
      withUnlockedArtis(artis => {
        if (!canSetCanvasFontFamily(artis, itemId)) {
          return;
        }
        const fontURLValue = fontURL || '';

        if (!fontURLValue) {
          // Only built-in fonts use updateProperty; omitting fontUrl prevents subset-font cache mismatches.
          artis.command.execute('item.updateProperty', { itemId, property: { fontFamily } });
        } else {
          artis.command.execute('item.setFontFamily', { itemId, fontFamily, fontUrl: fontURLValue });
        }
      });
    },
    screenshotItem: (itemId, time) => executeScreenshot(artisRef.current, itemId, time),
    renderCanvas: (itemIds, time) => {
      const current = artisRef.current;

      if (!current) {
        return Promise.resolve(undefined);
      }
      const ids = itemIds?.length ? itemIds : current.operations.getItemSchemas().flatMap(schema => typeof schema.id === 'string' ? [schema.id] : []);

      if (ids.length === 0) {
        return Promise.resolve(undefined);
      }

      return current.screenshot.generateByItemIds(ids, { time: time ?? current.renderer.time, size: [1536, 1536], fit: 'contain',
        cardCaptureMode: 'viewport', onCardCaptureFailure: 'placeholder' });
    },
    openTextGizmo: itemId => {
      withUnlockedArtis(artis => {
        const ops = (artis.operations as unknown) as OperationsOpenText;

        if (typeof ops.openTextGizmo === 'function') {
          ops.openTextGizmo(itemId);
        } else {
          artis.command.execute('selection.set', { newSelectedIds: [itemId] });
        }
      });
    },
    setCanvasBackground: background => {
      canvasBackgroundRef.current = background;
      setCanvasBackground(background);
      if (artisRef.current) {
        artisRef.current.setBackground(canvasBackgroundConfig(getTheme(), background));
      }
    },
    setFrameLayoutMode: (itemId, mode) => {
      withUnlockedArtis(artis => {
        artis.command.execute('frame.layoutMode', { frameId: itemId, targetMode: mode });
      });
    },
    updateItemProperty: (itemId, property) => {
      withUnlockedArtis(artis => {
        artis.command.execute('item.updateProperty', { itemId, property });
      });
    },
    getLayerTree: rootId => {
      const artis = artisRef.current;

      if (!artis) {
        return [];
      }
      const root = artis.operations.getItemSchema(rootId);

      if (!root) {
        return [];
      }
      if (root.type === ArtisItemType.EFFECTS) {
        return buildEffectsLayerTree(artis, rootId);
      }

      return buildStoreLayerTree(artis, rootId);
    },
    clearHover: () => {
      artisRef.current?.selection.clearHover();
    },
    setHoverItem: itemId => artisRef.current?.operations.setHoverItem(itemId) ?? false,
    setHoverRuntimeItem: runtimeId => artisRef.current?.operations.setHoverRuntimeItem(runtimeId) ?? false,
    clearHoverItem: () => {
      artisRef.current?.operations.clearHoverItem();
    },
    cancelCurrentInteraction,
    toggleLayerVisible: (node, visible) => {
      withUnlockedArtis(artis => {
        if (node.source === 'effects') {
          const item = artis.element.get(node.effectRootId ?? '');

          if (!isEffectsItem(item) || !item.subCompositionItemId) {
            return;
          }
          const compositionVfx = artis.item.findPlayerItemById(item.subCompositionItemId);
          const layer = compositionVfx
            ? compositionVfx.getDescendants().find(candidate => candidate.getInstanceId() === node.id)
            : undefined;

          layer?.setVisible(visible);
          if (layer) {
            bridge?.notifySessionChange?.([node.id]);
          }

          return;
        }
        artis.command.execute('item.updateProperty', { itemId: node.id, property: { visible } });
      });
    },
  };
}
