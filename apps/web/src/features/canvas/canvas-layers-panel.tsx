/**
 * Item hierarchy panel: show the full child tree in an overlay to the left of a selected container (group / artboard / animation),
 * with per-item visibility toggles, click-to-select rows, and collapsible nodes.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArtisItemType } from '@galacean/artis';
import type { ItemSchema, Box2 } from '@galacean/artis';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import type { IconName } from '../../components/icon';
import { ToolbarButton } from '../../components/ui';
import type { ArtisCanvasBridgeState, LayerNode } from './use-artis-canvas-bridge';
import { supportsCanvasLayersPanel } from './canvas-selection-model';
import { UI_DESIGN_SYSTEM_CARD_TYPE, UI_HTML_CARD_TYPE } from './ui-design-card';
const PANEL_GAP = 8;
const PANEL_EDGE = 4;

type PanelPos = { left: number; top: number }
const FALLBACK_POS: PanelPos = { left: 6, top: 12 };

const LAYER_ICON_BY_TYPE: Partial<Record<ItemSchema['type'], IconName>> = {
  [ArtisItemType.SHAPE]: 'shape',
  [ArtisItemType.PEN]: 'pen',
  [ArtisItemType.SPRITE]: 'picture',
  [ArtisItemType.TEXT]: 'text',
  [ArtisItemType.RICH_TEXT]: 'text',
  [ArtisItemType.VIDEO]: 'video',
  [ArtisItemType.GROUP]: 'group',
  [ArtisItemType.FRAME]: 'frame',
  [ArtisItemType.EFFECTS]: 'effect-generate',
  [ArtisItemType.GENERATOR]: 'image-generate',
  [ArtisItemType.CARD]: 'picture',
};

type CanvasLayersPanelProps = {
  bridge: ArtisCanvasBridgeState;
  locked: boolean;
  disabled: boolean;
  visible?: boolean;
  selectionViewBox: Box2 | undefined;
  canvasBounds: DOMRect | undefined;
}

export type CanvasLayersPanelToggleProps = {
  visible: boolean;
  onToggle: () => void;
}

/** Hierarchy panel toggle: share button semantics and visual states between single-item and group toolbars. */
export function CanvasLayersPanelToggleButton (props: CanvasLayersPanelToggleProps): React.JSX.Element {
  useLocale();
  const label = props.visible ? t('canvas:canvasLayersPanel.hiddenHierarchyPanel') : t('canvas:canvasLayersPanel.displayHierarchyPanel');

  return (
    <ToolbarButton
      label={label}
      active={props.visible}
      aria-pressed={props.visible}
      onClick={props.onToggle}
    >
      <Icon name='layers' />
    </ToolbarButton>
  );
}

/** Map editing item types (or animation subcomposition layer placeholder types) to display icons. */
function layerIcon (type: ItemSchema['type'], cardType?: string): IconName {
  if (type === ArtisItemType.CARD && cardType === UI_HTML_CARD_TYPE) {
    return 'code';
  }
  if (type === ArtisItemType.CARD && cardType === UI_DESIGN_SYSTEM_CARD_TYPE) {
    return 'swatchbook';
  }

  return LAYER_ICON_BY_TYPE[type] ?? 'shape';
}

/**
 * Calculate the panel anchor: place it to the left of the selection, against its edge; flip right when space is insufficient.
 * Center the panel's top edge vertically on the selection and clamp it within the visible canvas to prevent overflow.
 */
function computePos (box: Box2, width: number, height: number, canvasH: number): PanelPos {
  const selLeft = box.min.x;
  const selRight = box.max.x;
  const placeLeft = selLeft - width - PANEL_GAP >= PANEL_EDGE;
  const left = placeLeft ? selLeft - PANEL_GAP - width : selRight + PANEL_GAP;
  const topCenter = (box.min.y + box.max.y) / 2;
  let top = topCenter - height / 2;

  if (canvasH > 0) {
    top = Math.max(PANEL_EDGE, Math.min(top, canvasH - height - PANEL_EDGE));
  }

  return { left, top };
}

function LayerRow ({
  node,
  depth,
  locked,
  collapsedSet,
  onToggleCollapse,
  onToggleVisible,
  onSelect,
  onHover,
}: {
  node: LayerNode;
  depth: number;
  locked: boolean;
  collapsedSet: Set<string>;
  onToggleCollapse: (id: string) => void;
  onToggleVisible: (node: LayerNode, visible: boolean) => void;
  onSelect: (node: LayerNode) => void;
  onHover: (node: LayerNode) => void;
}): React.JSX.Element {
  useLocale();
  const hasChildren = node.children.length > 0;
  const selectable = node.source === 'store';
  const nextVisible = !node.visible;
  const collapsed = collapsedSet.has(node.id);

  return (
    <>
      <li
        className={`canvas-layers-row${selectable ? ' is-selectable' : ''}`}
        style={{ paddingLeft: 4 + depth * 14 }}
        onClick={selectable ? () => {
          onSelect(node);
        } : undefined}
        onMouseEnter={() => {
          onHover(node);
        }}
      >
        {hasChildren
          ? (
            <button
              type='button'
              className='canvas-layers-caret'
              aria-label={collapsed ? t('canvas:canvasLayersPanel.expand') : t('canvas:canvasLayersPanel.folding')}
              title={collapsed ? t('canvas:canvasLayersPanel.expand') : t('canvas:canvasLayersPanel.folding')}
              onClick={event => {
                event.stopPropagation();
                onToggleCollapse(node.id);
              }}
            >
              <Icon name={collapsed ? 'chevron-right' : 'chevron-down'} size={12} />
            </button>
          )
          : <span className='canvas-layers-caret is-empty' aria-hidden='true' />}
        <span className='canvas-layers-type-icon' aria-hidden='true'>
          <Icon name={layerIcon(node.type, node.cardType)} size={14} />
        </span>
        <span className='canvas-layers-name'>{node.name || t('canvas:canvasLayersPanel.unnamed')}</span>
        <button
          type='button'
          className={`canvas-layers-eye${node.visible ? '' : ' is-off'}`}
          aria-label={node.visible ? t('canvas:canvasLayersPanel.hide') : t('canvas:canvasLayersPanel.display')}
          title={node.visible ? t('canvas:canvasLayersPanel.hide') : t('canvas:canvasLayersPanel.display')}
          disabled={locked}
          onClick={event => {
            event.stopPropagation();
            onToggleVisible(node, nextVisible);
          }}
        >
          <Icon name={node.visible ? 'eye' : 'eye-off'} size={14} />
        </button>
      </li>
      {hasChildren && !collapsed
        ? node.children.map(child => (
          <LayerRow
            key={child.id}
            node={child}
            depth={depth + 1}
            locked={locked}
            collapsedSet={collapsedSet}
            onToggleCollapse={onToggleCollapse}
            onToggleVisible={onToggleVisible}
            onSelect={onSelect}
            onHover={onHover}
          />
        ))
        : null}
    </>
  );
}

/** Render the hierarchy overlay for a selected container; return null when no container children exist. */
export function CanvasLayersPanel (props: CanvasLayersPanelProps): React.JSX.Element | null {
  useLocale();
  const { bridge, locked, disabled, visible = true, selectionViewBox, canvasBounds } = props;
  // Animation subcomposition visibility toggles bypass commands and selection refresh; use a local tick to reread runtime visibility.
  const [, setTick] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const clearHoverItemRef = useRef(bridge.clearHoverItem);

  clearHoverItemRef.current = bridge.clearHoverItem;
  const rootSchema: ItemSchema | undefined = bridge.selectedItemSchemas[0];
  const rootId: string | undefined = bridge.selectedIds[0];

  let tree: LayerNode[] | null = null;

  if (
    !disabled &&
    !locked &&
    rootSchema &&
    rootId &&
    bridge.selectedIds.length === 1 &&
    supportsCanvasLayersPanel(rootSchema)
  ) {
    tree = bridge.getLayerTree(rootId);
  }

  // Measure after overlay mount/content changes and recalculate the anchor from the selection before the next frame to avoid jumps.
  useLayoutEffect(() => {
    const el = panelRef.current;

    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();

    setSize(prev => prev && Math.abs(prev.w - rect.width) < 1 && Math.abs(prev.h - rect.height) < 1
      ? prev
      : { w: rect.width, h: rect.height });
  }, [tree]);
  const panelActive = Boolean(visible && tree?.length);

  // Clear the panel's preselection box when selection roots change, the panel hides, or it unmounts.
  useEffect(() => {
    return () => {
      clearHoverItemRef.current();
    };
  }, [rootId, panelActive]);

  if (!visible || !tree || tree.length === 0) {
    return null;
  }

  const canvasH = canvasBounds?.height ?? bridge.canvasRef.current?.clientHeight ?? 0;
  const pos: PanelPos = size && selectionViewBox
    ? computePos(selectionViewBox, size.w, size.h, canvasH)
    : FALLBACK_POS;

  const handleHoverLeave = (): void => {
    bridge.clearHoverItem();
  };

  const handleToggleVisible = (node: LayerNode, visible: boolean): void => {
    handleHoverLeave();
    bridge.toggleLayerVisible(node, visible);
    setTick(value => value + 1);
  };
  const handleSelect = (node: LayerNode): void => {
    // Animation subcomposition layers are absent from Store and cannot be selected; click-to-select supports only Store children.
    if (node.source !== 'store') {
      return;
    }
    handleHoverLeave();
    bridge.setSelection([node.id]);
  };
  const handleToggleCollapse = (id: string): void => {
    handleHoverLeave();
    setCollapsed(prev => {
      const next = new Set(prev);

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });
  };
  const handleHoverEnter = (node: LayerNode): void => {
    if (node.source === 'store') {
      bridge.setHoverItem(node.id);
    } else {
      bridge.setHoverRuntimeItem(node.visible ? node.id : undefined);
    }
  };

  return (
    <div
      ref={panelRef}
      className='canvas-layers-panel'
      style={{ left: pos.left, top: pos.top }}
      aria-label={t('canvas:canvasLayersPanel.subElementLevel')}
      inert={locked}
      onPointerDown={event => {
        event.stopPropagation();
      }}
      onPointerMove={event => {
        event.stopPropagation();
      }}
      onPointerEnter={() => {
        bridge.clearHover();
      }}
    >
      <header className='canvas-layers-header'>
        <Icon name={layerIcon(rootSchema.type, rootSchema.type === ArtisItemType.CARD ? rootSchema.property.cardType : undefined)} size={14} />
        <span className='canvas-layers-title' title={rootSchema.name}>{rootSchema.name || t('canvas:canvasLayersPanel.element')}</span>
        <span className='canvas-layers-count' aria-label={t('canvas:canvasLayersPanel.numberOfElements')}>{tree.length}</span>
      </header>
      <ul className='canvas-layers-list' onMouseLeave={handleHoverLeave}>
        {tree.map(node => (
          <LayerRow
            key={node.id}
            node={node}
            depth={0}
            locked={locked}
            collapsedSet={collapsed}
            onToggleCollapse={handleToggleCollapse}
            onToggleVisible={handleToggleVisible}
            onSelect={handleSelect}
            onHover={handleHoverEnter}
          />
        ))}
      </ul>
    </div>
  );
}
