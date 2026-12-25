import { useSyncExternalStore } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { ATTACHMENT, cardChoice, cardKey, openWithRevision, setCardChoice, subscribeCards, subscribeOpenWith, workspaceDocumentRegistry } from '../code-workspace/document-open-with';
import { readerLabel, sources } from '../code-workspace/viewer-labels';
import { SubToolMenu } from './canvas-sub-tool-menu';

export function CardViewerMenu({ projectId, itemId, metadata, onManage }: {
  projectId: string;
  itemId: string;
  metadata: unknown;
  onManage?: () => void;
}): React.JSX.Element | null {
  useLocale();
  const key = cardKey(projectId, itemId);
  const choice = useSyncExternalStore(subscribeCards, () => cardChoice(key));

  useSyncExternalStore(subscribeOpenWith, openWithRevision);
  const raw = metadata as { mediaType?: string; source?: string; fileName?: string; mimeType?: string; viewType?: string } | undefined;
  const meta = raw?.fileName ? { source: raw.fileName, mediaType: raw.mimeType } : raw;

  if (!meta || typeof meta.mediaType !== 'string' || typeof meta.source !== 'string') { return null; }
  const document = { mediaType: meta.mediaType, entry: meta.source, viewType: raw?.viewType };
  const candidates = workspaceDocumentRegistry.candidates(document);
  const preferred = workspaceDocumentRegistry.select(document);
  const attachment = t('settings:openWith.attachment');
  const current = choice === ATTACHMENT || candidates.some(plugin => plugin.id === choice) ? choice : undefined;
  const options = [
    { id: undefined, label: t('settings:viewers.follow', { reader: preferred ? readerLabel(preferred) : attachment }), source: '' },
    ...candidates.map(plugin => ({ id: plugin.id, label: readerLabel(plugin), source: t(sources[plugin.source]) })),
    { id: ATTACHMENT, label: attachment, source: '' },
  ];

  return <div className='card-viewer-trigger'>
    <SubToolMenu label={t('settings:openWith.title')} trigger={<><Icon name='appstore' size={15} />{t('settings:openWith.title')}</>}
      openMode='click' floating closeOnSelect>
      <div className='card-viewer-options'>
        {options.map(option => <button type='button' key={option.id ?? ':default'} role='menuitemradio' aria-checked={option.id === current}
          onClick={() => setCardChoice(key, option.id)}>
          <span>{option.id === current && <Icon name='check' size={15} />}</span>
          <bdi>{option.label}</bdi>{option.source && <small>{option.source}</small>}
        </button>)}
        {onManage && <button type='button' role='menuitem' onClick={onManage}><Icon name='settings' size={15} />{t('settings:plugins.title')}</button>}
      </div>
    </SubToolMenu>
  </div>;
}
