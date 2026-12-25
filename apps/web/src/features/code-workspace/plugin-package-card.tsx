import { useContext, createContext, useState, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { pluginText } from '@galacean/artis-app-protocol';
import { triggerDownload } from '../canvas/canvas-export-service';
import { Icon } from '../../components/icon';
import { ToolbarButton } from '../../components/ui';
import { AppClient } from '../../shared/api/app-client';
import { usePlugins } from '../../shared/plugins';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { PluginReview } from '../settings/plugin-review';
import type { Resource, PackageCard } from './use-package-cards';
import { packageStatus, readProjectPackage } from './plugin-package';
import type { ReviewedPackage } from './plugin-package';
import './plugin-package-card.css';

const ProjectPackages = createContext<{
  projectId: string;
  show(source: ReviewedPackage): void;
  manage(id?: string): void;
} | undefined>(undefined);

export function ProjectPluginPackages({ projectId, cards, manage, children }: {
  projectId: string; cards: PackageCard[]; manage(id?: string): void; children: ReactNode;
}) {
  const [pending, show] = useState<ReviewedPackage>();

  return <ProjectPackages.Provider value={{ projectId, show, manage }}>
    {children}
    {cards.map(card => createPortal(<PluginPackageRenderer card={card} />, card.container, card.document.documentId + '/' + card.resource.hash))}
    {pending && <PluginReview source={pending} close={() => show(undefined)} manage={manage} />}
  </ProjectPackages.Provider>;
}

/** History and the selection toolbar resolve immutable resources only on request. */
export function PackageAction({ resource, toolbar = false }: { resource: Resource; toolbar?: boolean }) {
  useLocale();
  const project = useContext(ProjectPackages);
  const { catalog, failed, loading } = usePlugins();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), [resource.hash]);
  if (!project) { return null; }
  const installed = catalog.installed.find(item => item.userPackage?.fingerprint === resource.hash);
  const active = installed && catalog.enabled.some(item => item.id === installed.id);
  const label = busy ? t('app:workspace.loading') : active ? t('settings:plugins.manage')
    : installed ? t('settings:plugins.enable') : t('settings:plugins.install');
  const open = async () => {
    if (active) {
 project.manage();

 return;
}
    const controller = new AbortController();

    pending.current = controller;
    setBusy(true);
    setError(false);
    try {
      const source = await readProjectPackage(new AppClient(), project.projectId, resource, controller.signal);

      if (!controller.signal.aborted) { project.show(source); }
    } catch {
      if (!controller.signal.aborted) { setError(true); }
    } finally { setBusy(false); }
  };
  const disabled = busy || loading || failed;

  return <>
    {toolbar ? <ToolbarButton label={label} disabled={disabled} onClick={() => { void open(); }}>
      <Icon name={active ? 'settings' : 'appstore'} /></ToolbarButton>
      : <button type='button' className='secondary-button work-package-button' disabled={disabled}
        onClick={() => { void open(); }}>{label}</button>}
    {error && <small className='dialog-error' role='alert'>{t('settings:plugins.invalid')}</small>}
  </>;
}

function PluginPackageRenderer({ card }: { card: PackageCard }) {
  const { projectId, show, manage } = useContext(ProjectPackages)!;
  const { catalog, settings, loading, failed } = usePlugins();
  const locale = useLocale();
  const { document, resource } = card;
  const [source, setSource] = useState<ReviewedPackage>();
  const [invalid, setInvalid] = useState(false);
  const [downloadFailed, setDownloadFailed] = useState(false);
  const [client] = useState(() => new AppClient());
  const filename = document.fileName ?? document.entry.split('/').pop()!;
  const url = new URL(client.projectResourceURL(projectId, resource.hash), window.location.href);

  url.searchParams.set('download', '1');
  url.searchParams.set('name', filename);
  useEffect(() => {
    const controller = new AbortController();

    void readProjectPackage(client, projectId, resource, controller.signal).then(result => {
      if (!controller.signal.aborted) { setSource(result); }
    }).catch(() => { if (!controller.signal.aborted) { setInvalid(true); } });

    return () => controller.abort();
  }, [projectId, client, resource]);
  const pkg = source?.pkg;
  const status = source && packageStatus(source, catalog);
  const name = pkg ? pluginText(pkg.locales, locale, pkg.nameKey, pkg.name) : document.title;
  const active = status === 'active';
  const configure = active && pkg?.config && settings;
  const stateLabel = loading ? t('app:workspace.loading') : failed ? t('trace:sessionTracePage.loadingFailed')
    : active ? t('settings:plugins.enabled') : status === 'disabled' ? t('settings:plugins.installed')
      : status === 'conflict' ? t('settings:viewers.duplicate') : t('settings:plugins.checked');

  return <article className='plugin-package' data-package-state={status} aria-label={name}>
    <header>
      <span className='plugin-package-icon'><Icon name='appstore' size={25} /></span>
      <div><strong dir='auto'>{name}</strong><small dir='ltr'>{pkg ? pkg.id + ' · ' + pkg.version : filename}</small></div>
    </header>
    {pkg ? <>
      <p dir='auto'>{pluginText(pkg.locales, locale, pkg.descriptionKey, pkg.description)}</p>
      <div className='plugin-package-tags'>
        {pkg.contributes.skills.length > 0 && <span>Skill × {pkg.contributes.skills.length}</span>}
        {pkg.contributes.renderers.length > 0 && <span>{t('settings:plugins.reader')} × {pkg.contributes.renderers.length}</span>}
        {pkg.config && <span>{t('app:workspace.setting')} × {Object.keys(pkg.config).length}</span>}
      </div>
      <div className='plugin-package-status' role='status'>
        <Icon name={status === 'conflict' || failed ? 'exclamation' : 'check-circle'} size={15} />{stateLabel}
      </div>
    </> : <p role='status'>{invalid ? t('settings:plugins.invalid') : t('app:workspace.loading')}</p>}
    {downloadFailed && <small role='alert'>{t('settings:plugins.downloadFailed')}</small>}
    <footer>
      {source && <button className='plugin-package-details' type='button' onClick={() => show(source)}>{t('settings:plugins.details')}</button>}
      <a className='secondary-button document-attachment-download' href={url.href} download={filename}
        onClick={event => {
          event.preventDefault();
          setDownloadFailed(false);
          void client.transport.fetch(url.href).then(async response => {
            if (!response.ok) { throw new Error(); }
            triggerDownload(filename, await response.blob());
          }).catch(() => setDownloadFailed(true));
        }}>{t('canvas:canvasElementToolbar.download')}</a>
      {configure && <button className='secondary-button' type='button' onClick={() => manage('user-' + pkg.id)}>{t('app:workspace.setting')}</button>}
      {source && <button type='button' disabled={loading || failed} className='primary-button'
        onClick={() => active || status === 'conflict' ? manage() : show(source)}>
        {active || status === 'conflict' ? t('settings:plugins.manage') : status === 'disabled' ? t('settings:plugins.enable') : t('settings:plugins.install')}
      </button>}
    </footer>
  </article>;
}
