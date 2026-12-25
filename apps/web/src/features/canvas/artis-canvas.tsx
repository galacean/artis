import { productConfig } from 'virtual:product-config';
import { useEffect, useRef, useState } from 'react';
import type { DragEvent, RefObject } from 'react';
import type { ItemSchema } from '@galacean/artis';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { useTheme } from '../theme/use-theme';
import { Icon } from '../../components/icon';
import type { ArtisCanvasBridgeState, ArtisCanvasStatus } from './use-artis-canvas-bridge';
import { CanvasToolsOverlay } from './canvas-tools-overlay';
import { SubToolMenu } from './canvas-sub-tool-menu';
import { CanvasEscapeContext } from './canvas-escape-manager';
import { fileImportKind, readCanvasDragPayload } from '../../shared/canvas-drag-drop';
import { AnnotationLayer } from '../annotations/annotation-layer';
import { useAnnotations } from '../annotations/session';

type ArtisCanvasProps = {
  projectId: string;
  conversationId?: string;
  onManagePlugins?: () => void;
  canRedo: boolean;
  canUndo: boolean;
  canvasRef: RefObject<HTMLDivElement | null>;
  error?: string;
  locked: boolean;
  onAutoLayout: () => void;
  onFitAll: () => void;
  onFitSelected: () => void;
  onRedo: () => void;
  onSetZoom: (zoom: number) => void;
  onUndo: () => void;
  onZoomBy: (delta: number) => void;
  status: ArtisCanvasStatus;
  zoom: number;
  bridge: ArtisCanvasBridgeState;
  onExport: () => void;
  onAddToChat: (ids: string[], schemas: ItemSchema[]) => void;
}

const zoomPresets = [0.5, 1, 1.5, 2];
const BG_PRESET_COLORS = ['#FFFFFF', '#F8F8F8', '#F5F5F5', '#ECECEC', '#D9D9D9', '#000000', '#374151', '#52525B'] as const;
// Spacing for stacking multiple dragged assets, using the auto-layout item spacing baseline.
const DROP_STACKING_OFFSET = 20;
// Show the lock icon only after this duration to avoid flicker during brief proposal application.
const LOCK_BADGE_DELAY_MS = 500;

/** Position/placement overrides determined by a single drop; return an empty object for invalid drops to retain default auto placement. */
type DropPositionOverride = {
  placement?: { mode: 'preserve' };
  schema?: { property: { position: [number, number] } };
}

/**
 * Derive the baseline pixel coordinates (center-based) for `item.position` from the drop's DOM coordinates.
 * Invert the rendering transform `view = (pixel - center) * zoom + center + translation`.
 *
 * @param rect Canvas container DOM layout rectangle
 * @param clientX Horizontal viewport coordinate of the drop
 * @param clientY Vertical viewport coordinate of the drop
 * @param zoom Viewport zoom
 * @param translation Viewport translation
 * @returns Pixel center coordinates at the drop; undefined when valid viewport parameters are unavailable
 */
function surfaceToCanvasPosition (
  rect: DOMRect,
  clientX: number,
  clientY: number,
  zoom: number,
  translation: readonly [number, number],
): [number, number] | undefined {
  const { width, height } = rect;

  if (!width || !height || !Number.isFinite(zoom) || zoom === 0) {
    return undefined;
  }
  const cx = width / 2;
  const cy = height / 2;
  const dx = clientX - rect.left;
  const dy = clientY - rect.top;

  return [(dx - cx - translation[0]) / zoom + cx, (dy - cy - translation[1]) / zoom + cy];
}

/** Build preserve placement parameters for `asset.import` from drop pixel coordinates; return empty overrides when data is missing. */
function dropPositionOverride (position: [number, number] | undefined): DropPositionOverride {
  if (position === undefined) {
    return {};
  }

  return { placement: { mode: 'preserve' }, schema: { property: { position } } };
}

export function ArtisCanvas ({
  projectId,
  conversationId,
  onManagePlugins,
  canRedo,
  canUndo,
  canvasRef,
  error,
  locked,
  onAutoLayout,
  onFitAll,
  onFitSelected,
  onRedo,
  onSetZoom,
  onUndo,
  onZoomBy,
  status,
  zoom,
  bridge,
  onExport,
  onAddToChat,
}: ArtisCanvasProps): React.JSX.Element {
  useLocale();
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const theme = useTheme();
  const background = bridge.canvasBackground;
  const bgColor = background.type === 'color' ? background.color : productConfig.theme.modes[theme].bg;
  const zoomMenuRef = useRef<HTMLDivElement>(null);
  const lockOverlayRef = useRef<HTMLDivElement>(null);
  const artisCanvasRef = useRef<HTMLDivElement>(null);
  const [escapeVersion, setEscapeVersion] = useState(0);
  const [lockBadgeVisible, setLockBadgeVisible] = useState(false);
  const marks = useAnnotations();
  const disabled = status !== 'ready';

  const isBgTransparent = background.type === 'transparent';
  const bgDisplayColor = isBgTransparent ? 'transparent' : bgColor;
  const handleBgColorPick = (hex: string): void => {
    bridge.setCanvasBackground({ type: 'color', color: hex });
  };
  const handleBgTransparent = (): void => {
    bridge.setCanvasBackground({ type: 'transparent' });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target;

      if (event.key !== 'Escape' || !(target instanceof Node) || !artisCanvasRef.current?.contains(target)) {
        return;
      }
      if (marks?.active) {
        if (!event.isComposing) { marks.cancel(); }
        event.stopPropagation();

        return;
      }
      bridge.cancelCurrentInteraction();
      setEscapeVersion(version => version + 1);
      // Prevent Escape on the canvas from reaching Artis's default state.move shortcut and competing with snapshot cancellation.
      event.preventDefault();
      event.stopPropagation();
    };

    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [bridge, marks]);

  useEffect(() => {
    if (!locked) {
      setLockBadgeVisible(false);

      return;
    }
    const timer = setTimeout(() => setLockBadgeVisible(true), LOCK_BADGE_DELAY_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [locked]);

  useEffect(() => {
    if (!locked) {
      return;
    }
    setZoomMenuOpen(false);
    const overlay = lockOverlayRef.current;

    overlay?.focus({ preventScroll: true });
    if (!overlay) {
      return;
    }
    const blockWheel = (event: WheelEvent): void => {
      event.preventDefault();
    };

    overlay.addEventListener('wheel', blockWheel, { passive: false });

    return () => {
      overlay.removeEventListener('wheel', blockWheel);
    };
  }, [locked]);

  useEffect(() => {
    if (!zoomMenuOpen) {
      return;
    }
    const closeOnOutsideClick = (event: MouseEvent): void => {
      if (!zoomMenuRef.current?.contains(event.target as Node)) {
        setZoomMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', closeOnOutsideClick);

    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
    };
  }, [zoomMenuOpen]);

  useEffect(() => {
    setZoomMenuOpen(false);
  }, [escapeVersion]);

  const selectZoom = (nextZoom: number): void => {
    onSetZoom(nextZoom);
    setZoomMenuOpen(false);
  };

  const canAcceptDrop = !locked && !disabled;

  // Allow native drop only when dragging is accepted, and retain the drop-target highlight.
  const onDragOver = (event: DragEvent<HTMLDivElement>): void => {
    if (!canAcceptDrop) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer.dropEffect === 'none') {
      event.dataTransfer.dropEffect = 'copy';
    }
    if (!dropActive) {
      setDropActive(true);
    }
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>): void => {
    // Clear the highlight only when actually leaving the canvas container, rather than entering a child.
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setDropActive(false);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    setDropActive(false);
    if (!canAcceptDrop) {
      return;
    }
    event.preventDefault();
    const source = event.dataTransfer;
    // Drop pixel coordinates; use default auto placement when valid viewport parameters are unavailable.
    const rect = canvasRef.current?.getBoundingClientRect();
    const dropCanvas = rect
      ? surfaceToCanvasPosition(rect, event.clientX, event.clientY, bridge.zoom, bridge.viewTranslation)
      : undefined;
    // 1) Local files: detect image/video by MIME type or extension, import in a batch, and stack files at the drop point.
    const files = Array.from(source.files ?? []);

    if (files.length > 0) {
      let placed = 0;

      for (const file of files) {
        const kind = fileImportKind(file);

        if (!kind) {
          continue;
        }
        const position: [number, number] | undefined = dropCanvas === undefined
          ? undefined
          : [dropCanvas[0] + placed * DROP_STACKING_OFFSET, dropCanvas[1] + placed * DROP_STACKING_OFFSET];

        bridge.importAsset({
          kind,
          source: { type: 'file', file },
          ...dropPositionOverride(position),
          select: true,
        });
        placed++;
      }

      return;
    }
    // 2) Chat media: import URL resources at the drop point.
    const draggedMedia = readCanvasDragPayload(source);

    if (!draggedMedia) {
      return;
    }
    bridge.importAsset({
      kind: draggedMedia.kind,
      source: { type: 'url', url: draggedMedia.projectResource?.projectId === projectId ? draggedMedia.projectResource.path : draggedMedia.url },
      ...dropPositionOverride(dropCanvas),
      select: true,
    });
  };

  return (
    <CanvasEscapeContext.Provider value={escapeVersion}>
      <div ref={artisCanvasRef} className={`artis-canvas${locked ? ' is-agent-locked' : ''}${dropActive ? ' is-drop-accept' : ''}`} aria-busy={locked || undefined}>
        {/* The SDK gesture layer manages focus itself; focusing the container during bubbling blurs that layer and cancels dragging/scaling. */}
        <div dir='ltr' ref={canvasRef} className={`artis-canvas-surface${dropActive ? ' is-drop-active' : ''}`} inert={locked} tabIndex={0} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop} />
        <div className='canvas-toolbar' aria-label={t('canvas:artisCanvas.canvasTool')} inert={locked} onPointerDown={event => {
          event.stopPropagation();
        }}>
          <button type='button' data-tooltip={t('canvas:artisCanvas.undoCtrlZ')} data-tooltip-pos='top' aria-label={t('canvas:artisCanvas.cancellation')} disabled={disabled || !canUndo} onClick={onUndo} className='canvas-toolbar-button'>
            <Icon name='undo' />
          </button>
          <button type='button' data-tooltip={t('canvas:artisCanvas.redoCtrlShiftZ')} data-tooltip-pos='top' aria-label={t('canvas:artisCanvas.redo')} disabled={disabled || !canRedo} onClick={onRedo} className='canvas-toolbar-button'>
            <Icon name='redo' />
          </button>
          <span className='canvas-toolbar-separator' />
          <button type='button' data-tooltip={t('canvas:artisCanvas.magnify')} data-tooltip-pos='top' aria-label={t('canvas:artisCanvas.enlargeCanvas')} disabled={disabled} onClick={() => {
            onZoomBy(0.05);
          }} className='canvas-toolbar-button'>
            <Icon name='plus' />
          </button>
          <div ref={zoomMenuRef} className='canvas-zoom-anchor'>
            <button
              type='button'
              className={`canvas-zoom-trigger${zoomMenuOpen ? ' is-active' : ''}`}
              title={t('canvas:artisCanvas.selectScalingRatio')}
              aria-label={t('canvas:artisCanvas.currentZoomSelectZoomRatio', { value1: Math.round(zoom * 100) })}
              aria-haspopup='menu'
              aria-expanded={zoomMenuOpen}
              disabled={disabled}
              onClick={() => {
                setZoomMenuOpen(value => !value);
              }}
            >
              <span>{Math.round(zoom * 100)}%</span><Icon name='chevron-down' />
            </button>
            {zoomMenuOpen && (
              <div className='canvas-zoom-menu' role='menu' aria-label={t('canvas:artisCanvas.scalingRatio')}>
                <button type='button' role='menuitem' onClick={() => {
                  onZoomBy(0.05); setZoomMenuOpen(false);
                }}><Icon name='plus' /><span>{t('canvas:artisCanvas.zoomIn')}</span><kbd>+5%</kbd></button>
                <button type='button' role='menuitem' onClick={() => {
                  onZoomBy(-0.05); setZoomMenuOpen(false);
                }}><Icon name='minus' /><span>{t('canvas:artisCanvas.zoomOut')}</span><kbd>-5%</kbd></button>
                <button type='button' role='menuitem' onClick={() => {
                  onFitAll(); setZoomMenuOpen(false);
                }}><Icon name='fit-all' /><span>{t('canvas:artisCanvas.adaptToCanvas')}</span></button>
                <span className='canvas-zoom-menu-separator' />
                <p>{t('canvas:artisCanvas.zoomTo')}</p>
                <div className='canvas-zoom-presets'>
                  {zoomPresets.map(preset => (
                    <button key={preset} type='button' className={Math.round(zoom * 100) === preset * 100 ? 'is-selected' : ''} onClick={() => {
                      selectZoom(preset);
                    }}>
                      {preset * 100}%
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button type='button' data-tooltip={t('canvas:artisCanvas.reduce')} data-tooltip-pos='top' aria-label={t('canvas:artisCanvas.reduceCanvas')} disabled={disabled} onClick={() => {
            onZoomBy(-0.05);
          }} className='canvas-toolbar-button'>
            <Icon name='minus' />
          </button>
          <span className='canvas-toolbar-separator' />
          <button type='button' data-tooltip={t('canvas:artisCanvas.focusSelected')} data-tooltip-pos='top' aria-label={t('canvas:artisCanvas.focusOnSelectedElement')} disabled={disabled} onClick={onFitSelected} className='canvas-toolbar-button'>
            <Icon name='fit-selected' />
          </button>
          <button type='button' data-tooltip={t('canvas:artisCanvas.intelligentTypesetting')} data-tooltip-pos='top' aria-label={t('canvas:artisCanvas.oneClickIntelligentTypesetting')} disabled={disabled} onClick={onAutoLayout} className='canvas-toolbar-button'>
            <Icon name='auto-layout' />
          </button>
          <span className='canvas-toolbar-separator' />
          <SubToolMenu
            label={t('canvas:artisCanvas.canvasBackgroundColor')}
            openMode='click'
            placement='top'
            disabled={disabled}
            trigger={<Icon name='color-ring' />}
          >
            <div className='canvas-bg-panel-body'>
              <div className='canvas-color-grid'>
                {BG_PRESET_COLORS.map(hex => (
                  <button
                    key={hex}
                    type='button'
                    className={`canvas-color-tile${background.type === 'color' && bgColor.toLowerCase() === hex.toLowerCase() ? ' is-selected' : ''}`}
                    style={{ background: hex }}
                    aria-label={hex}
                    onClick={() => {
                      handleBgColorPick(hex);
                    }}
                  />
                ))}
              </div>
              <label className='canvas-color-native-wrap' title={t('canvas:artisCanvas.customColor')} aria-label={t('canvas:artisCanvas.customColor')}>
                <span className='canvas-color-native-swatch' style={{ background: bgDisplayColor }} aria-hidden />
                <input
                  type='color'
                  className='canvas-color-native'
                  value={isBgTransparent ? '#FFFFFF' : bgColor}
                  onChange={e => {
                    handleBgColorPick(e.currentTarget.value);
                  }}
                />
              </label>
              <button
                type='button'
                className={`canvas-bg-transparent-btn${isBgTransparent ? ' is-active' : ''}`}
                aria-pressed={isBgTransparent}
                onClick={handleBgTransparent}
              >
                <span className='canvas-bg-transparent-swatch' aria-hidden />
                <span>{t('canvas:artisCanvas.transparentBackground')}</span>
              </button>
            </div>
          </SubToolMenu>
        </div>
        {!locked && !disabled && <AnnotationLayer />}
        <CanvasToolsOverlay projectId={projectId} conversationId={conversationId} onManagePlugins={onManagePlugins} bridge={bridge}
          locked={locked} onExport={onExport} onAddToChat={onAddToChat} />
        {bridge.cardInteractionItemId && !locked && <div className='canvas-card-interaction' role='status' aria-live='polite'>
          <span className='canvas-card-interaction-dot' aria-hidden='true' />
          <strong>{t('canvas:artisCanvas.cardInteractionMode')}</strong>
          <span className='canvas-card-interaction-hint'>{t('canvas:artisCanvas.cardInteractionHint')}</span>
          <button type='button' className='secondary-button' onClick={bridge.exitCardInteraction}>{t('canvas:artisCanvas.exitCardInteraction')}</button>
        </div>}
        {status === 'unavailable' && (
          <div className='canvas-error'>
            <p>{error ?? t('canvas:artisCanvas.canvasIsCurrentlyUnavailable', { value1: productConfig.brand.name })}</p>
          </div>
        )}
        {dropActive && !locked && (
          <div className='canvas-drop-hint' aria-hidden='true'>
            <span>{t('canvas:artisCanvas.releaseToImportImageVideoIntoCanvas')}</span>
          </div>
        )}
        {locked && (
          <div
            ref={lockOverlayRef}
            className='canvas-lock-overlay'
            tabIndex={-1}
            aria-label={t('canvas:artisCanvas.duringAgentOperationCanvasHasBeenLocked')}
            onContextMenu={event => {
              event.preventDefault();
            }}
            onPointerDown={event => {
              event.preventDefault();
            }}
          >
            {lockBadgeVisible && <div className='canvas-lock-badge' role='status' aria-label={t('canvas:artisCanvas.duringAgentOperationCanvasHasBeenLocked')} data-tooltip={t('canvas:artisCanvas.duringAgentOperationCanvasHasBeenLocked')} data-tooltip-pos='right'><Icon name='lock' /></div>}
          </div>
        )}
      </div>
    </CanvasEscapeContext.Provider>
  );
}
