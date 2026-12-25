/**
 * Canvas item export dialog UI.
 *
 * Receive schema entries and a service instance (with Artis already injected), then classify the selection to display
 * available export options (image format / custom size / video parameters / PSD). Call only
 * service methods to export; keep business logic out of the dialog.
 */
import { useEffect, useRef, useState } from 'react';
import type { ItemSchema } from '@galacean/artis';
import type { ReactNode } from 'react';
import { translate as t, useDisplayMessage, LocalizedError, localizedMessage, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, ModalCloseButton } from '../../components/dialog';
import { ToolbarSelect } from '../../components/ui';
import {
  createCanvasExportJob,
  executeExportJobs,
  ExportCancelledError,
  triggerDownload,
} from './canvas-export-service';
import type { CanvasExportService } from './canvas-export-service';
import { useCanvasEscapeVersion } from './canvas-escape-manager';
import {
  createRasterExportTasks,
  getExportKind,
  recommendImageFormat,
  resolveExportSize,
} from './canvas-export-model';
import type { CanvasExportTask, ImageExportFormat, VideoExportFormat } from './canvas-export-model';
import { ExportSection, ExportSizeFields, FormatOptions } from './canvas-export-fields';
import { useExportSize } from './use-export-size';

const IMAGE_FORMATS: readonly ImageExportFormat[] = ['png', 'jpeg', 'webp'];
const VIDEO_FORMATS: readonly (VideoExportFormat | 'jpeg')[] = ['mp4', 'gif', 'jpeg'];
const DEFAULT_FPS = 30;

/** Calculate range slider progress fill (0%–100%) to drive the WebKit track gradient. */
function rangeFillPercent (value: number, min: number, max: number): string {
  if (max <= min) {
    return '0%';
  }
  const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));

  return `${pct}%`;
}

export type ExportDialogStatus = 'idle' | 'exporting' | 'success' | 'error'

export interface SelectionExport {
  matches(item: ItemSchema): boolean;
  count: number;
  summary: string;
  initialFormat: string;
  run(format: string): Promise<{ fileName: string; blob: Blob }[]>;
  controls(format: string, onChange: (format: string) => void, busy: boolean): ReactNode;
  notice?: ReactNode;
}

export type CanvasExportDialogProps = {
  schemas: ItemSchema[];
  selectionExport?: (schemas: ItemSchema[]) => SelectionExport;
  service: Pick<CanvasExportService, 'getNaturalSize' | 'dispatch'>;
  onClose: () => void;
}

function useRasterSettings (schemas: ItemSchema[], service: CanvasExportDialogProps['service'], allowPsd = false) {
  const [format, setFormat] = useState<ImageExportFormat | 'psd'>(allowPsd ? 'psd' : schemas[0] ? recommendImageFormat(schemas[0]) : 'png');
  const [mode, setMode] = useState<'part' | 'merge'>('part');
  const [quality, setQuality] = useState(0.92);
  const natural = schemas[0] ? service.getNaturalSize(mode === 'merge' && schemas.length > 1 ? schemas : schemas[0]) : {};
  const size = useExportSize(natural);

  return {
    schemas, allowPsd, format, setFormat, mode, setMode, quality, setQuality, natural, size,
    createTasks: () => createRasterExportTasks(schemas, { format, mode, quality, size: size.setting }, target => service.getNaturalSize(target)),
  };
}

function RasterExportSection (props: {
  settings: ReturnType<typeof useRasterSettings>;
  disabled: boolean;
  dismissSignal: number;
}): React.JSX.Element | null {
  useLocale();
  const { settings, disabled, dismissSignal } = props;

  if (settings.schemas.length === 0) {
    return null;
  }
  const prefix = settings.allowPsd ? t('canvas:canvasExportDialog.grouping') : t('canvas:canvasExportDialog.picture');
  const showMerge = settings.schemas.length > 1 && settings.format !== 'psd';
  const formatField = <FormatOptions label={settings.allowPsd ? t('canvas:canvasExportDialog.groupingFormat') : showMerge ? t('canvas:canvasExportDialog.pictureFormat') : t('canvas:canvasExportDialog.format')}
    options={settings.allowPsd ? ['psd', ...IMAGE_FORMATS] : IMAGE_FORMATS} value={settings.format}
    onChange={settings.setFormat} disabled={disabled} />;

  return (
    <ExportSection id={settings.allowPsd ? 'canvas-export-group' : 'canvas-export-media'} title={t('canvas:canvasExportDialog.element', { value1: prefix })}
      icon={settings.allowPsd ? 'layers' : 'picture'} className={settings.allowPsd ? 'canvas-export-group-section' : 'canvas-export-media-section'}>
      <div className='canvas-export-media-options'>
        {showMerge ? <div className='canvas-export-ui-layout'>
          <div className='canvas-export-field'>
            <label className='canvas-export-field-label'>{t('canvas:canvasExportDialog.exportMode')}</label>
            <ToolbarSelect className='canvas-export-method-select' ariaLabel={t('canvas:canvasExportDialog.exportMethod', { value1: prefix })} value={settings.mode}
              options={[{ value: 'part', label: t('canvas:canvasExportDialog.exportSeparately') }, { value: 'merge', label: t('canvas:canvasExportDialog.mergeExport') }]}
              onChange={value => { if (value === 'part' || value === 'merge') { settings.setMode(value); } }}
              disabled={disabled} dismissSignal={dismissSignal} />
          </div>
          {formatField}
        </div> : formatField}
        {settings.format !== 'psd' && <ExportSizeFields size={settings.size} ariaPrefix={prefix}
          label={settings.natural.width && settings.natural.height
            ? t('canvas:canvasExportDialog.customSizeDefault', { value1: settings.natural.width, value2: settings.natural.height })
            : t('canvas:canvasExportDialog.customSizeLeaveBlankForOriginalSize')} disabled={disabled} dismissSignal={dismissSignal} />}
        {(settings.format === 'jpeg' || settings.format === 'webp') && <div className='canvas-export-field'>
          <label className='canvas-export-field-label'>{t('canvas:canvasExportDialog.quality')}{Math.round(settings.quality * 100)}%</label>
          <input type='range' aria-label={t('canvas:canvasExportDialog.quality2', { value1: prefix })} min={0.1} max={1} step={0.05} value={settings.quality}
            style={{ '--range-progress': rangeFillPercent(settings.quality, 0.1, 1) } as React.CSSProperties}
            onChange={event => settings.setQuality(Number(event.target.value))} disabled={disabled} />
        </div>}
      </div>
    </ExportSection>
  );
}

export function CanvasExportDialog (props: CanvasExportDialogProps): React.JSX.Element {
  useLocale();
  const { schemas, service, onClose } = props;
  const extension = props.selectionExport?.(schemas);
  const extensionCount = extension?.count ?? 0;
  const canvasSchemas = extension ? schemas.filter(schema => !extension.matches(schema)) : schemas;
  const imageSchemas = canvasSchemas.filter(schema => getExportKind(schema) === 'image');
  const groupSchemas = canvasSchemas.filter(schema => getExportKind(schema) === 'group');
  const videoSchemas = canvasSchemas.filter(schema => getExportKind(schema) === 'video');
  const effectSchemas = canvasSchemas.filter(schema => getExportKind(schema) === 'effect');
  const unsupportedCount = canvasSchemas.filter(schema => getExportKind(schema) === 'unsupported').length;
  const dismissSignal = useCanvasEscapeVersion();
  const images = useRasterSettings(imageSchemas, service);
  const groups = useRasterSettings(groupSchemas, service, true);
  const videoSize = useExportSize(videoSchemas[0] ? service.getNaturalSize(videoSchemas[0]) : {});
  const [videoFormat, setVideoFormat] = useState<VideoExportFormat | 'jpeg'>('mp4');
  const [fps, setFps] = useState(DEFAULT_FPS);
  const [format, setFormat] = useState(extension?.initialFormat ?? '');

  const [status, setStatus] = useState<ExportDialogStatus>('idle');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useDisplayMessage();
  const cancelRef = useRef(false);

  useEffect(() => () => {
    cancelRef.current = true;
  }, []);

  const closeDialog = (): void => {
    cancelRef.current = true;
    onClose();
  };

  const runExport = async (): Promise<void> => {
    cancelRef.current = false;
    setStatus('exporting');
    setProgress(0);
    setMessage(undefined);
    try {
      const tasks: CanvasExportTask[] = [...images.createTasks(), ...groups.createTasks()];

      for (const schema of videoSchemas) {
        if (videoFormat === 'jpeg') {
          tasks.push({ kind: 'poster', schema });
          continue;
        }
        const natural = service.getNaturalSize(schema);
        const size = resolveExportSize(natural, videoSize.setting) ?? natural;

        if (!size.width || !size.height) {
          throw new LocalizedError('canvas:canvasExportDialog.videoSizeCannotBeDeterminedFillIn');
        }
        tasks.push({ kind: 'video', schema, options: { format: videoFormat, width: size.width, height: size.height, fps: videoFormat === 'gif' ? fps : undefined } });
      }
      tasks.push(...effectSchemas.map((schema): CanvasExportTask => ({ kind: 'effect', schema })));
      const jobs = tasks.map(task => createCanvasExportJob(service, task));

      if (extension && extension.count > 0) {
        jobs.push(() => extension.run(format));
      }
      const downloads = await executeExportJobs(jobs, { onProgress: setProgress, shouldCancel: () => cancelRef.current });

      if (downloads.length === 0) {
        setStatus('error');
        setMessage(localizedMessage('canvas:canvasExportDialog.noExportFileIsGenerated'));

        return;
      }
      downloads.forEach(({ fileName, blob }) => triggerDownload(fileName, blob));
      setMessage(localizedMessage('canvas:canvasExportDialog.filesHaveBeenExported', { value1: downloads.length }));
      setStatus('success');
    } catch (error) {
      if (error instanceof ExportCancelledError) {
        setStatus('idle');
        setProgress(0);

        return;
      }
      setStatus('error');
      setMessage(error instanceof Error ? error : localizedMessage('canvas:canvasExportDialog.exportFailed'));
    }
  };

  const cancelExport = (): void => {
    cancelRef.current = true;
  };
  const isExporting = status === 'exporting';
  const canExport = imageSchemas.length + groupSchemas.length + videoSchemas.length + effectSchemas.length + extensionCount > 0;
  const sectionCount = [imageSchemas.length, groupSchemas.length, videoSchemas.length, effectSchemas.length, extensionCount].filter(Boolean).length;
  const scrollBody = schemas.length > 8 || sectionCount > 2 || (typeof window !== 'undefined' && window.innerHeight < 420);
  const videoExportSection = videoSchemas.length > 0 && (
    <ExportSection id='canvas-export-video' title={t('canvas:canvasExportDialog.videoElement')} icon='video' className='canvas-export-video-section'>
      <div className='canvas-export-media-options'>
        <FormatOptions label={t('canvas:canvasExportDialog.videoFormat')} options={VIDEO_FORMATS} value={videoFormat} onChange={setVideoFormat} disabled={isExporting} />
        {videoFormat !== 'jpeg' && <ExportSizeFields size={videoSize} label={t('canvas:canvasExportDialog.dimensions')} ariaPrefix={t('canvas:canvasExportDialog.video')} disabled={isExporting} dismissSignal={dismissSignal} />}
        {videoFormat === 'gif' && (
          <div className='canvas-export-field'>
            <label className='canvas-export-field-label'>{t('canvas:canvasExportDialog.frameRate')}{fps}fps</label>
            <input
              type='range'
              aria-label={t('canvas:canvasExportDialog.videoFrameRate')}
              min={10}
              max={60}
              step={5}
              value={fps}
              style={{ '--range-progress': rangeFillPercent(fps, 10, 60) } as React.CSSProperties}
              onChange={e => {
                setFps(Number(e.target.value));
              }}
              disabled={isExporting}
            />
          </div>
        )}
      </div>
    </ExportSection>
  );

  return (
    <Dialog
      onClose={closeDialog}
      closeOnEscape={!isExporting}
      closeOnBackdrop={!isExporting}
      layout='sectioned'
      ariaLabel={t('canvas:canvasExportDialog.elementExport')}
      className='canvas-export-dialog'
    >
      <ModalCloseButton onClose={closeDialog} disabled={isExporting} autoFocus />
      <DialogHeader className='canvas-export-header'>
        <div className='canvas-export-heading-copy'>
          <DialogTitle>{t('canvas:canvasExportDialog.exportSelection')}</DialogTitle>
          <p className='modal-description'>{schemas.length} {t('canvas:canvasExportDialog.itemContent')}{imageSchemas.length} {t('canvas:canvasExportDialog.pictureElements')}{groupSchemas.length} {t('canvas:canvasExportDialog.grouping2')}{videoSchemas.length} {t('canvas:canvasExportDialog.videos')}{effectSchemas.length} {t('canvas:canvasExportDialog.animationEffect')}{extension?.summary}</p>
        </div>
      </DialogHeader>

      <DialogBody className={`canvas-export-body${scrollBody ? ' is-scrollable' : ''}`}>
        <RasterExportSection settings={groups} disabled={isExporting} dismissSignal={dismissSignal} />
        <RasterExportSection settings={images} disabled={isExporting} dismissSignal={dismissSignal} />
        {videoExportSection}
        {effectSchemas.length > 0 && <ExportSection id='canvas-export-effect' title={t('canvas:canvasExportDialog.dynamicEffectElement')} icon='effect-generate' className='canvas-export-effect-section'>
          <div className='canvas-export-ui-layout'>
            <FormatOptions label={t('canvas:canvasExportDialog.fileFormat')} options={['json'] as const} value='json' onChange={() => {}} disabled={isExporting} />
            <div className='canvas-export-ui-artifacts' aria-label={t('canvas:canvasExportDialog.selectedAnimation')}>
              <span className='canvas-export-field-label'>{t('canvas:canvasExportDialog.selectedAnimation')}</span>
              {effectSchemas.map((schema, index) => (
                <div className='canvas-export-ui-artifact' key={schema.id ?? index}>
                  <span className='canvas-export-ui-artifact-title' title={schema.name}>{schema.name || schema.id || t('canvas:canvasExportDialog.animation', { value1: index + 1 })}</span>
                </div>
              ))}
            </div>
          </div>
        </ExportSection>}
        {extension && extension.count > 0 && extension.controls(format, setFormat, isExporting)}
        {unsupportedCount > 0 && <p className='canvas-export-message' role='status'>{t('canvas:canvasExportDialog.elementsThatDoNotSupportExportHave', { value1: unsupportedCount })}</p>}
        {extension?.notice}
        {status === 'error' && (
          <p className='canvas-export-dialog-error'>{message}</p>
        )}
      </DialogBody>

      <DialogFooter className='row canvas-export-footer'>
        {isExporting && (
          <div className='canvas-export-progress'>
            <span className='canvas-export-progress-ring' role='progressbar' aria-label={t('canvas:canvasExportDialog.exportProgress')}
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}
              style={{ '--export-progress': `${Math.round(progress * 100)}%` } as React.CSSProperties} />
            <span>{progress > 0 ? `${Math.round(progress * 100)}%` : t('canvas:canvasExportDialog.inPreparation')}</span>
          </div>
        )}
        {status === 'success' && (
          <p className='canvas-export-dialog-success' role='status'>{message}</p>
        )}
        <button type='button' className='secondary-button' onClick={isExporting ? cancelExport : closeDialog}>{status === 'success' ? t('common:dialog.close') : t('common:confirmDialog.cancel')}</button>
        {canExport && <button
          type='button'
          className='primary-button'
          onClick={() => { void runExport(); }}
          disabled={isExporting}
        >
          <Icon name='download' /> {t('canvas:canvasContextMenu.export')}</button>}
      </DialogFooter>
    </Dialog>
  );
}
