import { useEffect, useState } from 'react';
import type { MediaModelDescriptor } from '@galacean/artis-app-protocol';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { CommitNumberInput, ToolbarButton, ToolbarSelect } from '../../components/ui';
import type { ExpandBox, ImageSize } from './canvas-image-expand-model';
import { expandBoxForRatio, expandBoxForTargetSize, expandPixelMargins, expandTargetSize } from './canvas-image-expand-model';
import type { ImageExpandProgress } from './canvas-image-expand-controller';
import { useCanvasEscapeVersion } from './canvas-escape-manager';

type Props = {
  box: ExpandBox;
  image: ImageSize;
  models: MediaModelDescriptor[];
  modelsReady: boolean;
  unavailableMessage?: string;
  status: 'idle' | 'preparing' | 'running' | 'success' | 'error' | 'cancelled';
  message?: string;
  progress?: ImageExpandProgress;
  retryAvailable: boolean;
  onConfigure: (box: ExpandBox, lockAspectRatio: boolean) => void;
  onCancel: () => void;
  onRetryImport: () => void;
  onApply: (prompt: string) => void;
}

function progressMessage (progress: ImageExpandProgress, message: string | undefined, retryAvailable: boolean): string {
  switch (progress.phase) {
    case 'preparing': return t('canvas:canvasImageExpandController.preparingToExpandImageInput');
    case 'uploading': return t('canvas:canvasImageExpandController.uploadingExpandedImageInput');
    case 'queued': return t('canvas:canvasImageExpandController.mediaTasksAreQueuing');
    case 'running': return t('canvas:canvasImageExpandController.mediaTaskGenerating');
    case 'importing': return t('canvas:canvasImageExpandController.importingImageExpansionResults');
    case 'success': return t('canvas:canvasImageExpandController.imageExpansionIsCompletedAndNewImage');
    case 'cancelled': return t('canvas:canvasImageExpandController.imageExpansionTaskHasBeenCancelled');
    case 'error': {
      const reason = message ?? t('canvas:canvasImageExpandController.imageExpansionFailed');

      return retryAvailable ? t('canvas:canvasImageExpandController.importCanBeRetried', { value1: reason }) : reason;
    }
  }
}

const DEFAULT_PROMPT = 'Extend the image naturally into the transparent areas while preserving the original content.';
const recommendedSizes = [
  { label: '1:1', value: '1*1' },
  { label: '3:4', value: '3*4' },
  { label: '2:3', value: '2*3' },
  { label: '9:16', value: '9*16' },
  { label: '4:3', value: '4*3' },
  { label: '3:2', value: '3*2' },
  { label: '16:9', value: '16*9' },
  { label: '4:5', value: '4*5' },
  { label: '5:4', value: '5*4' },
];

export function CanvasImageExpandToolbar ({ box, image, models, modelsReady, unavailableMessage, status, message, progress, retryAvailable, onConfigure, onCancel, onRetryImport, onApply }: Props): React.JSX.Element {
  useLocale();
  const [locked, setLocked] = useState(false);
  const [recommendedSize, setRecommendedSize] = useState('');
  const margins = expandPixelMargins(box, image);
  const target = expandTargetSize(image, margins);
  const [widthDraft, setWidthDraft] = useState(String(target.width));
  const [heightDraft, setHeightDraft] = useState(String(target.height));
  const busy = status === 'preparing' || status === 'running';
  const unavailable = !modelsReady || models.length === 0;
  const dismissSignal = useCanvasEscapeVersion();
  const modelTooltip = !modelsReady ? t('canvas:canvasImageExpandToolbar.readingMediaConfiguration') : unavailable ? unavailableMessage ?? t('canvas:canvasImageExpandToolbar.noAvailableInpaintModelIsConfigured') : `${models[0].label} · Inpaint`;
  const showProgress = Boolean(progress && (busy || progress.phase === 'importing' || progress.phase === 'error' || progress.phase === 'success'));

  useEffect(() => {
    setWidthDraft(String(target.width));
    setHeightDraft(String(target.height));
  }, [target.width, target.height]);

  const configureTargetSize = (width: number, height: number, centered = false): void => {
    const next = expandBoxForTargetSize(box, image, { width, height }, centered);
    const nextTarget = expandTargetSize(image, expandPixelMargins(next, image));

    setWidthDraft(String(nextTarget.width));
    setHeightDraft(String(nextTarget.height));
    onConfigure(next, locked);
  };

  const commitSize = (axis: 'width' | 'height', raw: string): void => {
    const value = Number(raw);

    if (!Number.isFinite(value) || value <= 0) {
      setWidthDraft(String(target.width));
      setHeightDraft(String(target.height));

      return;
    }
    const ratio = target.width / Math.max(1, target.height);
    const width = axis === 'width' ? value : locked ? value * ratio : target.width;
    const height = axis === 'height' ? value : locked ? value / ratio : target.height;

    setRecommendedSize('');
    configureTargetSize(width, height);
  };

  const handleRecommendedSize = (value: string): void => {
    setRecommendedSize(value);
    if (!value) {
      return;
    }
    const [widthRatio, heightRatio] = value.split('*').map(Number);

    if (!Number.isFinite(widthRatio) || !Number.isFinite(heightRatio) || widthRatio <= 0 || heightRatio <= 0) {
      return;
    }
    const next = expandBoxForRatio(image, widthRatio / heightRatio);
    const nextTarget = expandTargetSize(image, expandPixelMargins(next, image));

    setLocked(true);
    setWidthDraft(String(nextTarget.width));
    setHeightDraft(String(nextTarget.height));
    onConfigure(next, true);
  };

  return (
    <div className='canvas-image-expand-controls'>
      <div className='canvas-image-expand-row'>
        <span className='canvas-image-expand-label'><Icon name='image-expand' />{t('canvas:canvasElementToolbar.expandImage')}</span>
        <ToolbarButton label={t('canvas:canvasImageExpandToolbar.expandedGraphModelInformation')} tooltip={modelTooltip} tooltipPosition='top' className='canvas-image-expand-model-help'><Icon name='robot' /></ToolbarButton>
        <label className='canvas-image-size-input'>
          <span>W</span>
          <CommitNumberInput aria-label={t('canvas:canvasImageExpandToolbar.expandImageWidth')} min={image.width} max={8192} value={widthDraft} scrubFineStep={1} scrubPixelsPerStep={1} disabled={busy} onChange={setWidthDraft} onCommit={value => {
            commitSize('width', value);
          }} />
          <span>px</span>
        </label>
        <ToolbarButton label={locked ? t('canvas:canvasImageExpandToolbar.unlockExpansionRatioLock') : t('canvas:canvasImageExpandToolbar.lockImageExpansionRatio')} active={locked} aria-pressed={locked} disabled={busy} onClick={() => {
          setLocked(value => !value);
          onConfigure(box, !locked);
        }}><Icon name={locked ? 'lock' : 'unlock'} /></ToolbarButton>
        <label className='canvas-image-size-input'>
          <span>H</span>
          <CommitNumberInput aria-label={t('canvas:canvasImageExpandToolbar.expandPictureHeight')} min={image.height} max={8192} value={heightDraft} scrubFineStep={1} scrubPixelsPerStep={1} disabled={busy} onChange={setHeightDraft} onCommit={value => {
            commitSize('height', value);
          }} />
          <span>px</span>
        </label>
        <ToolbarSelect
          className='canvas-image-expand-recommended'
          ariaLabel={t('canvas:canvasImageExpandToolbar.recommendedSize')}
          placeholder={t('canvas:canvasImageExpandToolbar.recommendedSize')}
          value={recommendedSize}
          options={[{ label: t('canvas:canvasImageExpandToolbar.recommendedSize'), value: '' }, ...recommendedSizes]}
          disabled={busy}
          dismissSignal={dismissSignal}
          onChange={handleRecommendedSize}
        />
        <span className='canvas-toolbar-separator' />
        <button type='button' className='canvas-image-expand-cancel' disabled={busy} onClick={onCancel}>{t('common:confirmDialog.cancel')}</button>
        {busy && <button type='button' className='canvas-image-expand-cancel' onClick={onCancel}>{t('canvas:canvasImageExpandToolbar.stop')}</button>}
        {status === 'error' && retryAvailable && <button type='button' className='canvas-image-expand-retry' onClick={onRetryImport}>{t('canvas:canvasImageExpandToolbar.retryImport')}</button>}
        <button type='button' className='canvas-image-expand-apply' disabled={busy || unavailable} onClick={() => {
          onApply(DEFAULT_PROMPT);
        }}>{busy ? t('canvas:canvasImageExpandToolbar.generating') : unavailable ? t('canvas:canvasImageExpandToolbar.configureInpaintModel') : t('canvas:canvasImageExpandToolbar.edgeExpansion')}</button>
      </div>
      {showProgress && progress && (
        <div className={`canvas-image-expand-progress is-${progress.phase}`} role={progress.phase === 'error' ? 'alert' : 'status'} aria-label={t('canvas:canvasImageExpandToolbar.mapExpansionTaskProgress')}>
          <div className='canvas-image-expand-progress-label'><span>{progressMessage(progress, message, retryAvailable)}</span>{progress.percent !== undefined && <span>{Math.round(progress.percent)}%</span>}</div>
          <div className='canvas-image-expand-progress-track'><span style={{ width: `${Math.max(0, Math.min(100, progress.percent ?? (progress.phase === 'queued' ? 5 : progress.phase === 'running' ? 50 : 100)))}%` }} /></div>
        </div>
      )}
      {!showProgress && message && <span className={`canvas-image-expand-message is-${status}`} role={status === 'error' ? 'alert' : 'status'}>{message}</span>}
    </div>
  );
}
