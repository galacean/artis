import type { DragEvent } from 'react';
import type { MediaTaskRecord } from '@galacean/artis-app-protocol';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import type { IconName } from '../../components/icon';
import { projectAssetURL } from '../../shared/project-asset';
import { writeCanvasDragPayload } from '../../shared/canvas-drag-drop';
import type { CanvasImportKind } from '../../shared/canvas-drag-drop';
import { RegenerateAssetButton } from './regenerate-asset-button';

function sizeLabel (bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

export function MediaAssetCard ({ task, onRegenerate, regenerateDisabled = false }: { task: MediaTaskRecord; onRegenerate?: (task: MediaTaskRecord) => Promise<void>; regenerateDisabled?: boolean }): React.JSX.Element | null {
  useLocale();
  const url = task.file ? projectAssetURL(task.projectId, task.file.path) : undefined;

  if (!url || !task.file) {
    return null;
  }
  const kindIcon: IconName = task.surface === 'video' ? 'video' : task.surface === 'audio' ? 'audio' : 'picture';
  const fileName = task.file.path.split('/').at(-1) ?? task.file.path;
  const assetName = task.request.assetName?.trim() || fileName;
  const mediaLabel = task.surface === 'video' ? t('canvas:canvasExportDialog.video') : task.surface === 'audio' ? t('chat:mediaAssetCard.audio') : t('canvas:canvasExportDialog.picture');
  const modelLabel = task.surface === 'image' || task.surface === 'video' ? ` · ${task.model}` : '';
  const draggableKind: CanvasImportKind | undefined = task.surface === 'image' || task.surface === 'video' ? task.surface : undefined;
  const onDragStart = (event: DragEvent<HTMLImageElement | HTMLVideoElement>): void => {
    if (!draggableKind) {
      return;
    }
    writeCanvasDragPayload(event.dataTransfer, { kind: draggableKind, url,
      projectResource: { projectId: task.projectId, path: task.file!.path },
    });
  };

  return (
    <figure className={`media-asset-card is-${task.surface}`}>
      <div className={`media-asset-preview${draggableKind ? ' is-draggable' : ''}`}>
        {task.surface === 'image' && <img src={url} alt={task.request.prompt} loading='lazy' draggable={true} onDragStart={onDragStart} />}
        {task.surface === 'video' && <video src={url} controls playsInline preload='metadata' draggable={true} onDragStart={onDragStart} />}
        {task.surface === 'audio' && <div className='media-asset-audio'><Icon name='audio' aria-hidden /><audio src={url} controls preload='metadata' /></div>}
      </div>
      <figcaption>
        <span className='media-asset-kind'><Icon name={kindIcon} aria-hidden /></span>
        <span className='media-asset-meta'><strong title={assetName}>{assetName}</strong><small>{mediaLabel} · {sizeLabel(task.file.size)}{modelLabel}</small></span>
        {onRegenerate && <RegenerateAssetButton name={assetName} disabled={regenerateDisabled} onRegenerate={() => onRegenerate(task)} />}
        <a href={url} target='_blank' rel='noreferrer' data-tooltip={t('chat:mediaAssetCard.openResource')} data-tooltip-pos='top' aria-label={t('chat:mediaAssetCard.open', { value1: assetName })}><Icon name='export' /></a>
      </figcaption>
    </figure>
  );
}
