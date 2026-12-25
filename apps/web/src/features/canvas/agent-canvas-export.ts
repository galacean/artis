import { ArtisItemType } from '@galacean/artis';
import type { ItemSchema } from '@galacean/artis';
import type { CanvasExportRequest } from '@galacean/artis-app-protocol';
import type { CanvasExportService, ExportResult } from './canvas-export-service';
import { getExportKind, guessFileName } from './canvas-export-model';
import type { CanvasExportTask } from './canvas-export-model';

export class CanvasExportError extends Error {
  constructor (readonly code: string) {
    super(code);
  }
}

type ExportService = Pick<CanvasExportService,
  'getSchema' | 'getNaturalSize' | 'dispatch' | 'exportBatch'>

function nameExportForItems (result: ExportResult, items: ItemSchema[]): ExportResult {
  const names = items
    .filter(item => item.name?.trim())
    .map(item => guessFileName(item, ''));

  if (names.length === 0) {
    return result;
  }
  const extension = result.fileName.match(/\.[^.]+$/)?.[0] ?? '';
  const baseName = names.join('_').slice(0, 80);

  return { ...result, fileName: `${baseName}${extension}` };
}

function videoSize (service: ExportService, schema: NonNullable<ReturnType<ExportService['getSchema']>>): { width: number; height: number } {
  const size = service.getNaturalSize(schema);
  const width = Math.round(size.width ?? 0);
  const height = Math.round(size.height ?? 0);

  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1 || width > 8192 || height > 8192) {
    throw new CanvasExportError('EXPORT_INVALID_VIDEO_SIZE');
  }

  return { width, height };
}

export async function executeAgentCanvasExport (service: ExportService, request: CanvasExportRequest, isCancelled: () => boolean = () => false): Promise<ExportResult> {
  if (isCancelled()) {
    throw new CanvasExportError('EXPORT_CANCELLED');
  }
  const schemas = request.itemIds.map(id => service.getSchema(id));

  if (schemas.some(schema => !schema)) {
    throw new CanvasExportError('EXPORT_TARGET_NOT_FOUND');
  }
  const items = schemas as NonNullable<typeof schemas[number]>[];
  const single = items.length === 1 ? items[0] : undefined;

  if (request.format === 'png' || request.format === 'jpeg' || request.format === 'webp') {
    const options = { format: request.format };

    if (items.some(schema => !['image', 'group'].includes(getExportKind(schema)))) {
      throw new CanvasExportError('EXPORT_FORMAT_UNSUPPORTED');
    }
    if (!single) {
      return service.dispatch({ kind: 'merged-image', ids: request.itemIds, options }).then(result => nameExportForItems(result, items));
    }

    return service.dispatch({ kind: 'image', schema: single, options });
  }
  if (request.format === 'mp4' || request.format === 'gif') {
    if (single?.type !== ArtisItemType.VIDEO) {
      throw new CanvasExportError('EXPORT_FORMAT_UNSUPPORTED');
    }

    return service.dispatch({ kind: 'video', schema: single, options: { format: request.format, ...videoSize(service, single), shouldCancel: isCancelled } });
  }
  if (request.format === 'ge') {
    if (single?.type !== ArtisItemType.EFFECTS) {
      throw new CanvasExportError('EXPORT_FORMAT_UNSUPPORTED');
    }

    return service.dispatch({ kind: 'effect', schema: single });
  }
  if (request.format === 'psd') {
    if (single?.type !== ArtisItemType.GROUP) {
      throw new CanvasExportError('EXPORT_FORMAT_UNSUPPORTED');
    }

    return service.dispatch({ kind: 'psd', schema: single });
  }
  if (request.format === 'zip') {
    const tasks = items.map((schema): CanvasExportTask => {
      switch (getExportKind(schema)) {
        case 'video':
          return { kind: 'video', schema, options: { format: 'mp4', ...videoSize(service, schema), shouldCancel: isCancelled } };
        case 'effect':
          return { kind: 'effect', schema };
        case 'image':
        case 'group':
          return { kind: 'image', schema, options: { format: 'png' } };
        default:
          throw new CanvasExportError('EXPORT_FORMAT_UNSUPPORTED');
      }
    });

    return service.exportBatch(tasks, { shouldCancel: isCancelled }).then(result => nameExportForItems(result, items));
  }
  throw new CanvasExportError('EXPORT_FORMAT_UNSUPPORTED');
}
