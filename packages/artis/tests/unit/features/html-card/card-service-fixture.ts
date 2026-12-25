// @vitest-environment jsdom
import { vi } from 'vitest';
import { CardAutoHeightController } from '../../../../src/features/html-card/card-auto-height-controller';
import { CardContentController } from '../../../../src/features/html-card/card-content-controller';
import { CardInteractionController } from '../../../../src/features/html-card/card-interaction-controller';
import { createOverlayState } from '../../../../src/features/html-card/create-overlay-state';
import type { HTMLCardServiceOptions } from '../../../../src/features/html-card/types';
import { CardItem } from '../../../../src/core';
import type { CardTypeConfig, ViewportFitShiftParam, ViewportRange } from '../../../../src/core';
import { CardTypeRegistry,HTMLCardService } from '../../../../src/features/html-card';
import { Box2,Vector2,getBoxTransformFromBox } from '../../../../src/shared';

const SELECTION_EDGE_STYLE = { color: 0xFF0000, alpha: 1, width: 1.5 };

/** Construct an HTML card for overlay testing. */
export function createCard () {
  return new CardItem({
    id: 'card-1',
    name: 'HTML card',
    isCoreEditable: true,
    property: {
      cardType: 'preview',
      width: 200,
      height: 100,
      position: [0, 0],
    },
  });
}

/**
 * Construct an HTML card service with observable dependencies.
 * @param item Service management card.
 * @param options Editability, type configuration, and selection state.
 */
export function createManager (
  item: CardItem,
  options: {
    editable?: boolean;
    cardTypeConfig?: Partial<CardTypeConfig>;
    cardFocusShiftParam?: ViewportFitShiftParam;
    selectedItemIds?: string[];
    preSelectedItemId?: string;
    viewport?: { zoom: number; translation: [number, number] };
    viewportSize?: { width: number; height: number };
    canvasEventTarget?: HTMLElement;
  } = {},
) {
  const viewportFit = vi.fn();
  const setSelectedItemIds = vi.fn();
  const setCardItemHeight = vi.fn((_id: string, height: number) => {
    item.property.height = height;
  });
  const beginCardResizeHistory = vi.fn();
  const endCardResizeHistory = vi.fn();
  const container = document.createElement('div');

  Object.defineProperties(container, {
    offsetWidth: { value: options.viewportSize?.width ?? 0 },
    offsetHeight: { value: options.viewportSize?.height ?? 0 },
  });
  container.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    right: item.property.width,
    bottom: item.property.height,
    width: item.property.width,
    height: item.property.height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  const box = new Box2(new Vector2(0, 0), new Vector2(item.property.width, item.property.height));
  const getPixelBox = vi.fn((_id: string) => box);
  const getViewportFocusBox = vi.fn((_id: string, _shiftParam: ViewportFitShiftParam) => box);
  const getViewportRangeByBox = vi.fn((_box: Box2, _scale?: number, maxScaleOverride?: number, minScaleOverride?: number): ViewportRange => ({
    minScale: minScaleOverride,
    maxScale: maxScaleOverride,
    minTranslation: [-100, -50],
    maxTranslation: [100, 50],
  }));
  const getViewportRange = vi.fn((): ViewportRange => ({ minScale: 0.05, maxScale: 10 }));
  const setViewportRange = vi.fn();
  const registry = new CardTypeRegistry();
  const eventListeners = new Map<string, (...args: unknown[]) => void>();

  registry.register({
    type: item.property.cardType,
    label: item.property.cardType,
    iconUrl: '',
    html: () => ({ content: { kind: 'dom', render: () => undefined } }),
    autoHeight: true,
    autoScale: false,
    editable: options.editable,
    ...options.cardTypeConfig,
  });
  const serviceOptions: HTMLCardServiceOptions = {
    container,
    emitter: {
      on: vi.fn((event: string, listener: (...args: unknown[]) => void) => {
        eventListeners.set(event, listener);

        return () => eventListeners.delete(event);
      }),
    } as never,
    cardFocusShiftParam: options.cardFocusShiftParam,
    getItems: () => [item],
    getViewBox: () => box,
    getPixelBox,
    getCanvasEventTarget: () => options.canvasEventTarget,
    getViewportFocusBox,
    getViewportRangeByBox,
    getViewTransform: () => getBoxTransformFromBox(box),
    getViewport: () => options.viewport ?? { zoom: 1, translation: [0, 0] },
    setViewport: vi.fn(),
    getViewportRange,
    setViewportRange,
    viewportFit,
    layoutMutation: { setHeight: setCardItemHeight },
    historyBatch: { begin: beginCardResizeHistory, end: endCardResizeHistory },
    getSelectedItemIds: () => options.selectedItemIds ?? [],
    setSelectedItemIds,
    getPreSelectedItemId: () => options.preSelectedItemId,
    getSelectionEdgeStyle: () => SELECTION_EDGE_STYLE,
    getPreSelectionEdgeStyle: () => ({ color: 0xEB5E00, alpha: 1, width: 3 }),
    registry,
  };
  let manager: HTMLCardService | undefined;
  const state = createOverlayState();
  const renderImmediately = vi.fn();
  const invalidateCardHTML = vi.fn();
  const scheduleRender = vi.fn();
  const exitElementTargeting = vi.fn();
  const resolveTypeConfig = (card: CardItem) => registry.get(card.property.cardType);
  const autoHeight = new CardAutoHeightController({ state, options: serviceOptions, renderImmediately, resolveTypeConfig });
  const interaction = new CardInteractionController({
    state, options: serviceOptions, resolveTypeConfig,
    resolveHTML: () => ({ content: { kind: 'dom', render: () => undefined } }),
    isEditableCard: () => options.editable !== false,
  });
  const content = new CardContentController({
    state, options: serviceOptions,
    invalidateContentInteractionZones: id => interaction.invalidateContentInteractionZones(id),
    isAutoHeightEnabled: card => autoHeight.isAutoHeightEnabled(card),
    getWindow: () => window, invalidateCardHTML, scheduleRender,
    handleAutoHeightMeasurement: (id, measurement) => autoHeight.handleAutoHeightMeasurement(id, measurement),
    setAutoHeightStreamPhase: (id, phase) => autoHeight.setAutoHeightStreamPhase(id, phase),
    exitElementTargeting, cleanupAutoHeight: id => autoHeight.cleanupAutoHeight(id),
  });

  return {
    get manager () {
      return manager ??= new HTMLCardService(serviceOptions);
    },
    state, autoHeight, interaction, content, renderImmediately,
    container,
    setCardItemHeight,
    beginCardResizeHistory,
    endCardResizeHistory,
    setSelectedItemIds,
    setViewport: serviceOptions.setViewport,
    getViewportFocusBox,
    getPixelBox,
    getViewportRangeByBox,
    setViewportRange,
    viewportFit,
    invalidateCardHTML,
    scheduleRender,
    exitElementTargeting,
    emit: (event: string, ...args: unknown[]) => eventListeners.get(event)?.(...args),
  };
}

/**
 * Construct a DOMRect replacement from four boundary values.
 * @param left Left boundary.
 * @param top Top boundary.
 * @param right Right boundary.
 * @param bottom Lower boundary.
 */
export function rect (left: number, top: number, right: number, bottom: number): DOMRect {
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
    x: left,
    y: top,
    toJSON: () => ({}),
  };
}
