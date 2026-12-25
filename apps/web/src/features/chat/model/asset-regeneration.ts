import type { CanvasExportFormat, MediaTaskRecord, RunTask } from '@galacean/artis-app-protocol';
import { extensions } from '../../../shared/extensions';
import { translate as t } from '../../../shared/i18n';

export type AssetRegeneration = { message: string; task: RunTask }

export function mediaRegeneration (task: MediaTaskRecord): AssetRegeneration {
  return {
    message: t('chat:assetRegeneration.regenerate', { value1: task.request.assetName ?? t('chat:assetRegeneration.mediaResources') }),
    task: extensions!.plugins.regenerateMedia(task.id),
  };
}

export function exportRegeneration (assetName: string, request: { format: CanvasExportFormat; itemIds: string[] }): AssetRegeneration {
  return {
    message: t('chat:assetRegeneration.reExport', { value1: assetName }),
    task: { kind: 'agent', regenerateExport: request },
  };
}
