import { useEffect, useRef } from 'react';
import { ArtisItemType, AssetType, GeneratorType, spec } from '@galacean/artis';
import type { Artis } from '@galacean/artis';

// 选区标签图标宽高 15px，距选框上边 5.5px。
const ICON_SIZE = 15;
const ICON_OFFSET = ICON_SIZE + 5.5;

/**
 * @internal
 * 渲染跟随选框的图片格式图标，区分普通图片与已加载的 GIF 资源。
 * 通过引擎更新直接同步 DOM 位置和旋转，组件卸载或实例变化时取消监听。
 * @param props 组件属性
 * @param props.artis 提供选区、资源表及引擎更新事件的编辑器实例
 * @returns 不参与鼠标命中的选区图标浮层
 */
export function SelectionImageIcon ({ artis }: { artis: Artis }) {
  const iconRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const icon = iconRef.current;

    if (!icon) {
      return;
    }

    /**
     * @internal
     * 根据当前单选元素更新图标格式、位置和旋转角度。
     * 无有效选框、多选、移动中、关闭信息显示或非图片类元素时隐藏图标。
     */
    const updateIcon = () => {
      const gizmo = artis.gizmoManager.get('resize-selection');
      const selected = gizmo?.selectedItems[0];

      if (!gizmo || !selected || gizmo.selectedItems.length !== 1 || !gizmo.config.infoShowEnabled
        || gizmo.wireframe.box.isEmpty() || artis.editor2D.getSelectionTransformKind() === 'move') {
        icon.hidden = true;

        return;
      }
      const elementId = artis.item.toElementId(selected.getInstanceId());
      const item = artis.item.getArtisItem(elementId);
      const usesImageIcon = item
        ? item.type === ArtisItemType.SPRITE || item.type === ArtisItemType.CARD
          || (item.type === ArtisItemType.GENERATOR && item.generatorType === GeneratorType.IMAGE)
        : selected.type !== spec.ItemType.null && selected.type !== spec.ItemType.text && selected.type !== spec.ItemType.video;

      if (!usesImageIcon) {
        icon.hidden = true;

        return;
      }
      const { edges, box } = gizmo.wireframe;
      const [top, next] = edges.map(edge => edge.start).sort((a, b) => a.y - b.y);
      let x = box.min.x;
      let y = box.min.y - ICON_OFFSET;
      let rotation = 0;

      if (top && next) {
        const [left, right] = top.x <= next.x ? [top, next] : [next, top];

        rotation = Math.atan2(right.y - left.y, right.x - left.x);
        x = left.x + Math.sin(rotation) * ICON_OFFSET;
        y = left.y - Math.cos(rotation) * ICON_OFFSET;
      }
      const isGif = artis.assets.getAssetsByElementId(elementId)
        .some(asset => asset.type === AssetType.IMAGE && asset.animation?.format === 'gif');

      icon.dataset.format = isGif ? 'gif' : 'image';
      icon.style.transform = `translate(${x}px, ${y}px) rotate(${rotation}rad)`;
      icon.hidden = false;
    };

    updateIcon();

    return artis.editor2D.getEngine().on('update', updateIcon);
  }, [artis]);

  return (
    <span ref={iconRef} className='artis-page-selection-image-icon' aria-hidden='true' hidden>
      <svg width={ICON_SIZE} height={ICON_SIZE} viewBox='0 0 16 16' fill='none' stroke='currentColor' strokeWidth='1.2' strokeLinecap='round' strokeLinejoin='round'>
        <g data-format='image'>
          <rect x='1.4' y='1.4' width='13.2' height='13.2' rx='1.2' />
          <circle cx='5.2' cy='5.3' r='1.1' />
          <path d='m1.8 12.3 4.1-3.1 2.2 1.7 2.3-3 4 4.1' />
        </g>
        <g data-format='gif'>
          <rect x='0.8' y='3.25' width='14.4' height='9.5' rx='1.6' />
          <path d='M5.7 6.2H3.8V9.8H5.7V8.25H4.9M7.6 6.2v3.6m4.6-3.6H9.6v3.6m0-1.7h2' />
        </g>
      </svg>
    </span>
  );
}
