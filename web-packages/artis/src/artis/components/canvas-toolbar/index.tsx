/* 左下角画布工具条（共享组件）：撤销/重做 · zoom · 适应画布 · 一键智能排版
 * Artis / SceneArtis 两个页面复用同一实现。
 *
 * 能力映射（统一走推荐入口）：
 *   撤销/重做 → artis.history.undo()/redo()，禁用态随 'history.change' 事件刷新
 *   zoom       → artis.view.zoom 读取 + 'view.transform' 事件；写入走 command.execute('viewport.zoom', { zoomDelta, center })（delta 语义，setZoom 内部钳位）
 *   适应画布   → command.execute('viewport.fitToItems', { itemIds })，由命令统一读取像素包围盒
 *   智能排版   → command.execute('page.autoLayout', { ids?, mode: ADAPTIVE, gap, focus, padding })；多选时仅排版选中元素
 *
 * compact=true 时仅渲染「适应画布 + zoom」。
 *
 * 挂载方式：通过 React Portal 把工具条 portal 进 Artis 的「场景渲染容器」
 * `[data-artis-player-container]`（renderer.playerAdapter.playerContainer），锚其左下角（absolute;
 * left/bottom）。跟随该容器 resize；context-lost 走 engine 就地自恢复（playerContainer 存活，
 * 不重建），仅在手动 artis.recreate()（彻底换实例）时随新实例重新查询并重挂。
 */
import { useEffect, useState, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Dropdown } from 'antd';
import { GlobalLayoutMode } from '@galacean/artis';
import type { BaseArtis , Artis, SceneArtis} from '@galacean/artis';
import { resolveAutoLayoutTarget } from './auto-layout-target';
import type { AutoLayoutTarget } from './auto-layout-target';
import styles from './index.module.less';

export type CanvasToolbarProps = {
  artis: Artis | SceneArtis | null;
  /** compact=true 时只渲染「适应画布 + zoom」两块（供只读复现页）。默认 false 渲染全部。 */
  compact?: boolean;
  /** 工具条配色主题：'dark'（默认）/ 'light'（与页面浮层控件一致）。 */
  theme?: 'light' | 'dark';
  /** 智能排版命令执行后的范围通知，供测试面板记录结果。 */
  onAutoLayoutApplied?: (target: AutoLayoutTarget) => void;
}

type AnyArtis = Artis | SceneArtis

/** 内联 SVG：撤销（箭头向左） */
function UndoIcon (): React.ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M3 6h7.5a3.5 3.5 0 0 1 0 7H7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 6 6 3M3 6l3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 内联 SVG：重做（箭头向右，撤销镜像） */
function RedoIcon (): React.ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M13 6H5.5a3.5 3.5 0 0 0 0 7H9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13 6 10 3M13 6l-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 适应画布：由 fitToItems 命令统一读取全部元素的像素包围盒。 */
function fitAll (artis: AnyArtis): void {
  artis.command.execute('viewport.fitToItems', { itemIds: undefined });
}

/**
 * 聚焦选中元素：把 elementId 集合交给 viewport.fitToItems，由命令统一读取像素包围盒。
 * selection 以 instanceId 为基准，需经 toElementId 翻译回 elementId。
 * 无选中元素时退化为 fitAll（聚焦全部），与「适应画布」行为一致，避免空操作无反馈。
 */
function fitSelected (artis: AnyArtis): void {
  const elementIds = artis.selection.getSelectedIds()
    .map(instId => artis.item.toElementId(instId))
    .filter(id => artis.item.getArtisItem(id) != null);

  if (elementIds.length === 0) {
    fitAll(artis);

    return;
  }
  artis.command.execute('viewport.fitToItems', { itemIds: elementIds });
}

export const CanvasToolbar = function CanvasToolbar ({
  artis,
  compact = false,
  theme = 'dark',
  onAutoLayoutApplied,
}: CanvasToolbarProps) {
  const [zoom, setZoom] = useState(1);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  // 场景渲染容器（data-artis-player-container）：工具条 portal 挂载目标。artis 尚未就绪或容器未创建时为 null，
  // 此时工具条不渲染（artis 就绪后重挂即可见）。
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);

  // 定位带 data-artis-player-container 标记的场景容器。随 artis 变化重查（含重建后的新实例）。
  useEffect(() => {
    if (!artis) {
      setMountNode(null);

      return;
    }
    const playerContainer = artis.container.querySelector<HTMLElement>('[data-artis-player-container]');

    setMountNode(playerContainer);
  }, [artis]);

  // 初始读取 + 订阅视口变化刷新 zoom 显示
  useEffect(() => {
    if (!artis) {
      setZoom(1);
      setCanUndo(false);
      setCanRedo(false);

      return;
    }
    setZoom(artis.view.zoom);
    setCanUndo(artis.history.canUndo());
    setCanRedo(artis.history.canRedo());

    const onViewport = (state: { zoom: number }): void => {
      setZoom(state.zoom);
    };
    const onUndoRedo = (): void => {
      setCanUndo(artis.history.canUndo());
      setCanRedo(artis.history.canRedo());
    };
    const baseArtis = artis as BaseArtis;

    baseArtis.on('view.transform', onViewport);
    baseArtis.on('history.change', onUndoRedo);

    return () => {
      baseArtis.off('view.transform', onViewport);
      baseArtis.off('history.change', onUndoRedo);
    };
  }, [artis]);

  const zoomPct = useMemo(() => Math.round(zoom * 100), [zoom]);

  const handleUndo = useCallback(() => {
    artis?.history.undo();
  }, [artis]);

  const handleRedo = useCallback(() => {
    artis?.history.redo();
  }, [artis]);

  // zoom ±5%：delta 语义，setZoom 内部钳位到 [minZoom, maxZoom]
  const handleZoomDelta = useCallback((delta: number) => {
    if (!artis) {
      return;
    }
    artis.command.execute('viewport.zoom', { zoomDelta: delta, center: artis.view.center });
  }, [artis]);

  // 缩放至绝对值（菜单里的整档）
  const handleZoomTo = useCallback((targetZoom: number) => {
    if (!artis) {
      return;
    }
    const delta = targetZoom - artis.view.zoom;

    if (delta === 0) {
      return;
    }
    artis.command.execute('viewport.zoom', { zoomDelta: delta, center: artis.view.center });
  }, [artis]);

  const handleFit = useCallback(() => {
    if (!artis) {
      return;
    }
    fitAll(artis);
  }, [artis]);

  // 聚焦选中元素：取选中元素 viewBox 并集后命令式 fit（无选中时退化为适应画布）
  const handleFitSelected = useCallback(() => {
    if (!artis) {
      return;
    }
    fitSelected(artis);
  }, [artis]);

  const handleAutoLayout = useCallback(() => {
    if (!artis) {
      return;
    }
    const target = resolveAutoLayoutTarget(artis);

    artis.command.execute('page.autoLayout', {
      param: {
        mode: GlobalLayoutMode.ADAPTIVE,
        ...(target.ids ? { ids: target.ids } : {}),
        gap: 20,
        focus: true,
        padding: { left: 200, right: 40, top: 40, bottom: 40 },
      },
    });
    onAutoLayoutApplied?.(target);
  }, [artis, onAutoLayoutApplied]);

  const disabled = !artis;

  // zoom 数字点击出的菜单：放大/缩小/适应画布/缩放至各档
  const zoomMenu = {
    items: [
      { key: 'in', label: '放大（+5%）', onClick: () => handleZoomDelta(0.05) },
      { key: 'out', label: '缩小（-5%）', onClick: () => handleZoomDelta(-0.05) },
      { key: 'fit', label: '适应画布', onClick: handleFit },
      { key: 'fitSelected', label: '聚焦选中', onClick: handleFitSelected },
      { type: 'divider' as const },
      { key: 'label', label: '缩放至', disabled: true, className: styles.menuLabel },
      { key: '100', label: '100%', onClick: () => handleZoomTo(1) },
      { key: '50', label: '50%', onClick: () => handleZoomTo(0.5) },
      { key: '150', label: '150%', onClick: () => handleZoomTo(1.5) },
      { key: '200', label: '200%', onClick: () => handleZoomTo(2) },
    ],
  };

  // artis 未就绪或场景渲染容器尚未创建时不渲染（就绪后重挂即可见）
  if (!mountNode) {
    return null;
  }

  return createPortal(
    <div className={`${styles.shell}${theme === 'light' ? ` ${styles.shellLight}` : ''}`} onPointerDown={e => e.stopPropagation()}>
      {!compact && (
        <>
          <button
            className={`${styles.btn} ${(!canUndo || disabled) ? styles.btnDisabled : ''}`}
            title="撤销 Ctrl+Z"
            disabled={disabled || !canUndo}
            onClick={handleUndo}
          >
            <UndoIcon />
          </button>
          <button
            className={`${styles.btn} ${(!canRedo || disabled) ? styles.btnDisabled : ''}`}
            title="重做 Ctrl+Shift+Z"
            disabled={disabled || !canRedo}
            onClick={handleRedo}
          >
            <RedoIcon />
          </button>
          <span className={styles.sep} />
        </>
      )}

      <button
        className={`${styles.btn} ${disabled ? styles.btnDisabled : ''}`}
        title="缩小 -5%"
        disabled={disabled}
        onClick={() => handleZoomDelta(-0.05)}
      >
        −
      </button>
      <Dropdown menu={zoomMenu} trigger={['click']}>
        <button className={styles.zoomNum} title="点击选择缩放比例" disabled={disabled}>
          {zoomPct}% ▾
        </button>
      </Dropdown>
      <button
        className={`${styles.btn} ${disabled ? styles.btnDisabled : ''}`}
        title="放大 +5%"
        disabled={disabled}
        onClick={() => handleZoomDelta(0.05)}
      >
        +
      </button>
      <span className={styles.sep} />

      <button
        className={`${styles.btn} ${styles.withText} ${disabled ? styles.btnDisabled : ''}`}
        title="适应画布"
        disabled={disabled}
        onClick={handleFit}
      >
        ⤢ 适应画布
      </button>

      {!compact && (
        <button
          className={`${styles.btn} ${styles.withText} ${disabled ? styles.btnDisabled : ''}`}
          title="聚焦选中元素"
          disabled={disabled}
          onClick={handleFitSelected}
        >
          ◎ 聚焦选中
        </button>
      )}

      {!compact && (
        <button
          className={`${styles.btn} ${styles.withText} ${disabled ? styles.btnDisabled : ''}`}
          title="智能排版（多选时仅排版选中元素）"
          disabled={disabled}
          onClick={handleAutoLayout}
        >
          ◫ 智能排版
        </button>
      )}
    </div>,
    mountNode,
  );
};
