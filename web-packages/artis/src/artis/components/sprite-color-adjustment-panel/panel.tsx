import { createPortal } from 'react-dom';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Artis, BaseArtis, SceneArtis, SpriteColorAdjustment } from '@galacean/artis';
import { generateSpriteColorAdjustedBase64, isSpriteItem, normalizeSpriteColorAdjustment } from '@galacean/artis';

type SpriteColorAdjustmentArtis = Artis | SceneArtis

export type SpriteColorAdjustmentPanelProps = {
  artis: SpriteColorAdjustmentArtis | null;
  targetId: string | null;
  onClose: () => void;
}

const COLOR_FIELDS: readonly { key: keyof SpriteColorAdjustment; label: string; min: number; max: number }[] = [
  { key: 'hue', label: '色相', min: -180, max: 180 },
  { key: 'saturation', label: '饱和度', min: -100, max: 100 },
  { key: 'brightness', label: '亮度', min: -100, max: 100 },
  { key: 'contrast', label: '对比度', min: -100, max: 100 },
];

function getPlayerContainer (artis: SpriteColorAdjustmentArtis): HTMLElement | null {
  return artis.container.querySelector<HTMLElement>('[data-artis-player-container]');
}

export function SpriteColorAdjustmentPanel ({ artis, targetId, onClose }: SpriteColorAdjustmentPanelProps) {
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);
  const [draft, setDraft] = useState<SpriteColorAdjustment>({ hue: 0, saturation: 0, brightness: 0, contrast: 0 });
  const draftRef = useRef(draft);
  const adjustmentRequestRef = useRef(0);
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [, setRevision] = useState(0);
  const panelRef = useRef<HTMLElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [previewCenterOffset, setPreviewCenterOffset] = useState<number | null>(null);

  const target = (() => {
    if (!artis || !targetId) {
      return undefined;
    }
    const item = artis.item.getArtisItem(targetId);

    return item && isSpriteItem(item) ? item : undefined;
  })();

  useEffect(() => {
    if (!artis || !targetId) {
      setMountNode(null);

      return;
    }
    setMountNode(getPlayerContainer(artis));
  }, [artis, targetId]);

  // 面板跟随元素属性变化、拖拽和视口变换重新计算位置。
  useEffect(() => {
    if (!artis || !targetId) {
      return;
    }
    const baseArtis = artis as BaseArtis;
    const refresh = (): void => setRevision(value => value + 1);
    const onPropertyChange = (info: { id: string }): void => {
      if (info.id === targetId) {
        refresh();
      }
    };

    baseArtis.on('view.transform', refresh);
    baseArtis.on('item.drag', refresh);
    baseArtis.on('item.dragend', refresh);
    baseArtis.on('item.propertychange', onPropertyChange);
    window.addEventListener('resize', refresh);
    window.addEventListener('scroll', refresh, true);
    const playerContainer = getPlayerContainer(artis);
    const resizeObserver = playerContainer && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(refresh)
      : undefined;

    resizeObserver?.observe(playerContainer!);

    return () => {
      baseArtis.off('view.transform', refresh);
      baseArtis.off('item.drag', refresh);
      baseArtis.off('item.dragend', refresh);
      baseArtis.off('item.propertychange', onPropertyChange);
      window.removeEventListener('resize', refresh);
      window.removeEventListener('scroll', refresh, true);
      resizeObserver?.disconnect();
    };
  }, [artis, targetId]);

  useEffect(() => {
    const adjustmentRequests = adjustmentRequestRef;

    if (target) {
      draftRef.current = normalizeSpriteColorAdjustment(target.property.colorAdjustment);
      setDraft(draftRef.current);
      setError(null);
    }

    return () => {
      adjustmentRequests.current++;
    };
  }, [artis, targetId, target]);

  useEffect(() => {
    if (!target) {
      setPreviewUrl('');

      return;
    }
    let active = true;

    void generateSpriteColorAdjustedBase64(target.property.image, draft)
      .then(url => {
        if (active) {
          setPreviewUrl(url);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      });

    return () => {
      active = false;
    };
  }, [target, draft]);

  // 用图片展示区自身的中心定位，避免下方控制区高度影响图片与元素的居中关系。
  useLayoutEffect(() => {
    const panelElement = panelRef.current;
    const previewElement = previewRef.current;

    if (!panelElement || !previewElement) {
      return;
    }
    const panelRect = panelElement.getBoundingClientRect();
    const previewRect = previewElement.getBoundingClientRect();

    setPreviewCenterOffset(previewRect.top - panelRect.top + previewRect.height / 2);
  }, [targetId, previewUrl, error]);

  if (!mountNode || !target || !targetId) {
    return null;
  }

  const playerRect = mountNode.getBoundingClientRect();
  const viewBox = artis?.item.getViewBox(targetId);

  if (!artis || !viewBox || viewBox.isEmpty()) {
    return null;
  }

  const style = {
    left: playerRect.left + viewBox.max.x + 30,
    top: playerRect.top + (viewBox.min.y + viewBox.max.y) / 2 - (previewCenterOffset ?? 0),
    visibility: previewCenterOffset === null ? 'hidden' as const : 'visible' as const,
  };

  const applyAdjustment = (adjustment: SpriteColorAdjustment): void => {
    draftRef.current = adjustment;
    setDraft(adjustment);
    setError(null);
    const request = ++adjustmentRequestRef.current;

    // 资源服务仅提交最新调色请求；旧请求的错误也不覆盖当前面板状态。
    void artis.operations.setSpriteColorAdjustment(targetId, adjustment).catch((reason: unknown) => {
      if (request === adjustmentRequestRef.current) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    });
  };

  const updateDraft = (key: keyof SpriteColorAdjustment, value: number): void => {
    applyAdjustment({ ...draftRef.current, [key]: value });
  };

  const resetDraft = (): void => {
    applyAdjustment(normalizeSpriteColorAdjustment());
  };

  return createPortal(
    <section ref={panelRef} className='artis-sprite-color-adjustment-panel' style={style} aria-label='图片调色面板'>
      <header className='artis-sprite-color-adjustment-header'>
        <div>
          <h3>图片调色</h3>
          <span>修改参数后实时作用于图片</span>
        </div>
        <div className='artis-sprite-color-adjustment-actions'>
          <button type='button' className='artis-sprite-color-adjustment-reset' onClick={resetDraft}>还原</button>
          <button type='button' className='artis-sprite-color-adjustment-close' aria-label='关闭调色面板' onClick={onClose}>×</button>
        </div>
      </header>
      <div ref={previewRef} className='artis-sprite-color-adjustment-preview-wrap'>
        {previewUrl ? <img className='artis-sprite-color-adjustment-preview' src={previewUrl} alt='调色预览' /> : <span>正在生成预览…</span>}
      </div>
      <div className='artis-sprite-color-adjustment-controls'>
        {COLOR_FIELDS.map(({ key, label, min, max }) => (
          <label key={key} className='artis-sprite-color-adjustment-row'>
            <span>{label}</span>
            <input
              type='range'
              min={min}
              max={max}
              step='1'
              value={draft[key]}
              onChange={event => updateDraft(key, Number(event.target.value))}
            />
            <output>{draft[key]}</output>
          </label>
        ))}
      </div>
      {error && <div className='artis-sprite-color-adjustment-error' role='alert'>{error}</div>}
    </section>,
    document.body,
  );
}
