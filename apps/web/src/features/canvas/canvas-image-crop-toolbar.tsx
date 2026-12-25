import { useEffect, useState } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { CommitNumberInput, ToolbarButton, ToolbarSelect } from '../../components/ui';
import type { CropBox, ImageSize } from './canvas-image-crop-model';
import { cropBoxForRatio, cropPixelSize, resizeCropPixels } from './canvas-image-crop-model';
import { useCanvasEscapeVersion } from './canvas-escape-manager';

type Props = {
  box: CropBox;
  image: ImageSize;
  onConfigure: (box: CropBox, lock: boolean) => void;
  onCancel: () => void;
  onApply: () => void;
}

export function CanvasImageCropToolbar ({ box, image, onConfigure, onCancel, onApply }: Props): React.JSX.Element {
  useLocale();
  const ratios = [
  { label: t('canvas:canvasImageCropToolbar.freedom'), value: '0' },
  { label: '1:1', value: '1' },
  { label: '4:3', value: String(4 / 3) },
  { label: '3:4', value: String(3 / 4) },
  { label: '16:9', value: String(16 / 9) },
  { label: '9:16', value: String(9 / 16) },
];
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');
  const [ratioValue, setRatioValue] = useState('0');
  const dismissSignal = useCanvasEscapeVersion();
  const size = cropPixelSize(box, image);
  const [widthDraft, setWidthDraft] = useState(String(size.width));
  const [heightDraft, setHeightDraft] = useState(String(size.height));

  useEffect(() => {
    setWidthDraft(String(size.width));
    setHeightDraft(String(size.height));
  }, [size.width, size.height]);

  const commitSize = (axis: 'width' | 'height', raw: string): void => {
    const value = Number(raw);

    if (!Number.isFinite(value) || value < 1) {
      setWidthDraft(String(size.width));
      setHeightDraft(String(size.height));

      return;
    }
    const next = resizeCropPixels(box, image, axis, value, locked);
    const nextSize = cropPixelSize(next, image);

    setWidthDraft(String(nextSize.width));
    setHeightDraft(String(nextSize.height));
    onConfigure(next, locked);
  };

  const apply = (): void => {
    try {
      setError('');
      onApply();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('canvas:canvasImageCropToolbar.croppingFailed'));
    }
  };

  return (
    <div className='canvas-image-crop-controls'>
      <span className='canvas-image-crop-label'><Icon name='crop' />{t('canvas:canvasElementToolbar.cutting')}</span>
      <label className='canvas-image-size-input'>
        <span>W</span>
        <CommitNumberInput aria-label={t('canvas:canvasImageCropToolbar.cuttingWidth')} min={1} max={image.width} value={widthDraft} scrubFineStep={1} scrubPixelsPerStep={1} onChange={setWidthDraft} onCommit={value => {
          commitSize('width', value);
        }} />
        <span>px</span>
      </label>
      <ToolbarButton label={locked ? t('canvas:canvasImageCropToolbar.releaseProportionLock') : t('canvas:canvasImageCropToolbar.lockRatio')} active={locked} aria-pressed={locked} onClick={() => {
        setLocked(value => !value);
        onConfigure(box, !locked);
      }}><Icon name={locked ? 'lock' : 'unlock'} /></ToolbarButton>
      <label className='canvas-image-size-input'>
        <span>H</span>
        <CommitNumberInput aria-label={t('canvas:canvasImageCropToolbar.cuttingHeight')} min={1} max={image.height} value={heightDraft} scrubFineStep={1} scrubPixelsPerStep={1} onChange={setHeightDraft} onCommit={value => {
          commitSize('height', value);
        }} />
        <span>px</span>
      </label>
      <ToolbarSelect ariaLabel={t('canvas:canvasImageCropToolbar.croppingRatio')} value={ratioValue} options={ratios} dismissSignal={dismissSignal} onChange={value => {
        setRatioValue(value);
        const ratio = Number(value);

        if (ratio > 0) {
          onConfigure(cropBoxForRatio(image, ratio), true);
          setLocked(true);
        } else {
          onConfigure(box, false);
          setLocked(false);
        }
      }} />
      <span className='canvas-toolbar-separator' />
      <button type='button' className='canvas-image-crop-cancel' onClick={onCancel}>{t('common:confirmDialog.cancel')}</button>
      <button type='button' className='canvas-image-crop-apply' onClick={apply}>{t('canvas:canvasElementToolbar.cutting')}</button>
      {error && <span className='canvas-image-crop-error' role='alert'>{error}</span>}
    </div>
  );
}
