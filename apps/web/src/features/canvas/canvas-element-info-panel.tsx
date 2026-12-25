/**
 * Single-item info panel: show prompt, model, references, aspect ratio, and resolution.
 * Support copying the prompt.
 */
import { useRef, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';
import type { ItemSchema } from '@galacean/artis';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { ModalCloseButton } from '../../components/dialog';
import { useUIDismissible } from '../../components/ui';
import { getCreativeInfo } from './canvas-selection-model';
import { WorkSyncStatus } from './work-sync-status';

type InfoFieldProps = {
  label: string;
  value: string | number | undefined;
  copyable?: boolean;
}

function InfoField ({ label, value, copyable }: InfoFieldProps): React.JSX.Element | null {
  useLocale();
  const [copied, setCopied] = useState(false);

  if (value === undefined || value === null || value === '') {
    return null;
  }
  const handleCopy = () => {
    void navigator.clipboard.writeText(String(value)).then(() => {
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, 1500);
    });
  };

  return (
    <div className='canvas-info-field'>
      <span className='canvas-info-field-label'>{label}</span>
      <span className='canvas-info-field-value'>{String(value)}</span>
      {copyable && (
        <button
          type='button'
          className='canvas-info-copy'
          aria-label={t('canvas:canvasContextMenu.copy')}
          onClick={handleCopy}
        >
          {copied ? t('canvas:canvasElementInfoPanel.copied') : <Icon name='copy' />}
        </button>
      )}
    </div>
  );
}

type CanvasElementInfoPanelProps = {
  schema: ItemSchema;
  onClose: () => void;
  projectId?: string;
  conversationId?: string;
  style?: CSSProperties;
  anchorRef?: RefObject<HTMLDivElement | null>;
}

export function CanvasElementInfoPanel (props: CanvasElementInfoPanelProps): React.JSX.Element {
  useLocale();
  const panelRef = useRef<HTMLDivElement>(null);

  useUIDismissible({ open: true, onDismiss: props.onClose, insideRefs: props.anchorRef ? [panelRef, props.anchorRef] : [panelRef] });
  const info = getCreativeInfo(props.schema);
  const work = props.schema.extension?.artisWorkspace as { workId?: string } | undefined;
  const refs = typeof info.references === 'string'
    ? info.references
    : Array.isArray(info.references)
      ? info.references.join(', ')
      : undefined;

  return (
    <div ref={panelRef} className='canvas-info-panel' style={props.style} onPointerDown={event => event.stopPropagation()}>
      <ModalCloseButton onClose={props.onClose} autoFocus />
      <div className='canvas-info-panel-header'>
        <span>{work?.workId ? t('app:workSync.info') : t('canvas:canvasElementInfoPanel.generateInformation')}</span>
      </div>
      {props.projectId && props.conversationId && work?.workId && <WorkSyncStatus key={work.workId} projectId={props.projectId} conversationId={props.conversationId} workId={work.workId} />}
      <InfoField label={t('canvas:canvasElementInfoPanel.promptWord')} value={info.prompt} copyable />
      <InfoField label={t('canvas:canvasElementInfoPanel.model')} value={info.model} />
      {refs && <InfoField label={t('canvas:canvasElementInfoPanel.referenceMaterial')} value={refs} />}
      {info.duration !== undefined && <InfoField label={t('canvas:canvasElementInfoPanel.duration')} value={`${info.duration}s`} />}
      <InfoField label={t('canvas:canvasElementInfoPanel.proportion')} value={info.ratio} />
      <InfoField label={t('canvas:canvasElementInfoPanel.resolution')} value={info.resolution} />
      {!work?.workId && !info.prompt && !info.model && !info.ratio && !info.resolution && !refs && info.duration === undefined && (
        <p className='canvas-info-empty'>{t('canvas:canvasElementInfoPanel.noInformationGeneratedYet')}</p>
      )}
    </div>
  );
}
