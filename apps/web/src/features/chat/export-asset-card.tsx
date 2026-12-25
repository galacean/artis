import type { CanvasExportResult } from '@galacean/artis-app-protocol';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { projectExportURL } from '../../shared/project-asset';
import { RegenerateAssetButton } from './regenerate-asset-button';

type ExportAsset = NonNullable<CanvasExportResult['asset']>

export function ExportAssetCard ({ asset, projectId, onRegenerate, regenerateDisabled }: { asset: ExportAsset; projectId?: string; onRegenerate?: () => Promise<void>; regenerateDisabled?: boolean }): React.JSX.Element | null {
  useLocale();
  const url = projectId ? projectExportURL(projectId, asset.path, asset.fileName) : undefined;

  if (!url) {
    return null;
  }
  const size = asset.size >= 1024 * 1024 ? `${(asset.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.ceil(asset.size / 1024)} KB`;

  return (
    <div className='export-asset-card'>
      <span className='export-asset-icon'><Icon name='download' aria-hidden /></span>
      <span className='export-asset-meta'><strong>{asset.fileName}</strong><small>{size}</small></span>
      {onRegenerate && <RegenerateAssetButton name={asset.fileName} disabled={regenerateDisabled} onRegenerate={onRegenerate} />}
      <a href={url} aria-label={t('chat:exportAssetCard.download', { value1: asset.fileName })} data-tooltip={t('chat:exportAssetCard.downloadExportFile')} data-tooltip-pos='top'><Icon name='download' aria-hidden /></a>
    </div>
  );
}
