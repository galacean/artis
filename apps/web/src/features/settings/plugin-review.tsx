import { useRef, useState } from 'react';
import { composerFields, pluginText } from '@galacean/artis-app-protocol';
import { Dialog, DialogTitle, ModalCloseButton } from '../../components/dialog';
import { Icon } from '../../components/icon';
import { usePlugins } from '../../shared/plugins';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { checkRenderers } from '../code-workspace/renderer-check';
import { packageStatus } from '../code-workspace/plugin-package';
import type { ReviewedPackage } from '../code-workspace/plugin-package';
import { pluginError } from './plugin-labels';
import './plugin-review.css';

export function PluginReview({ source, close, manage }: {
  source: ReviewedPackage;
  close(): void;
  manage?(id?: string): void;
}) {
  const { pkg, fingerprint } = source;
  const { catalog, installPlugin, setEnabled, loading, failed, settings } = usePlugins();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState<unknown>();
  const status = packageStatus(source, catalog);
  const id = 'user-' + pkg.id;
  const canConfigure = status === 'active' && pkg.config && settings;
  const title = pluginText(pkg.locales, locale, pkg.nameKey, pkg.name);
  const { skills, renderers, composerMode } = pkg.contributes;
  const available = status === 'available';
  const submit = async (enable: boolean) => {
    if (submitting.current || !installPlugin || (enable && !setEnabled) || (!available && status !== 'disabled')) { return; }
    submitting.current = true;
    setBusy(true);
    setError(undefined);
    try {
      if (available) {
        if (renderers.length) { await checkRenderers(renderers, AbortSignal.timeout(30000), pkg.config, pkg.locales); }
        await installPlugin(pkg);
      }
      // If activation fails the installed, disabled package remains available for retry.
      if (enable) { await setEnabled!(id, true, fingerprint); }
      close();
    } catch (cause) {
      setError(cause);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return <Dialog className='plugin-review' backdropClassName='plugin-review-backdrop' ariaLabelledBy='plugin-review-title'
    onClose={busy ? undefined : close} closeOnEscape closeOnBackdrop={!busy}>
    <ModalCloseButton onClose={close} disabled={busy} />
    <div className='plugin-review-heading'>
      <span className='plugin-package-icon'><Icon name='appstore' size={23} /></span>
      <div><DialogTitle id='plugin-review-title'><bdi>{title}</bdi></DialogTitle><small dir='ltr'>{pkg.id} · {pkg.version}</small></div>
    </div>
    <div className='plugin-review-content'>
      <p dir='auto'>{pluginText(pkg.locales, locale, pkg.descriptionKey, pkg.description)}</p>
      {composerMode && <section>
        <strong>{t('chat:chatComposer.taskType')} · <bdi>{pluginText(pkg.locales, locale, composerMode.labelKey, composerMode.label)}</bdi></strong>
        <p>{composerFields(composerMode, pkg.config).map(({ field }) => pluginText(pkg.locales, locale, field.titleKey, field.title)).join(' · ')}</p>
      </section>}
      {skills.map(skill => <section key={skill.id}>
        <strong>Skill · <bdi>{skill.id}</bdi></strong>
        <p dir='auto'>{skill.description}</p>
        <pre className='skill-package-review' dir='auto'>{skill.instructions}</pre>
      </section>)}
      {renderers.map(renderer => <section key={renderer.id}>
        <strong dir='auto'>{pluginText(pkg.locales, locale, renderer.nameKey, renderer.name)}</strong>
        <p dir='ltr'>{[...renderer.extensions, ...renderer.mediaTypes].join(' · ')}</p>
      </section>)}
      {renderers.length > 0 && <p>{t('settings:viewers.permission')}</p>}
      {pkg.config && <section>
        <strong>{t('app:workspace.setting')}</strong>
        <p>{Object.values(pkg.config).map(field => pluginText(pkg.locales, locale, field.titleKey, field.title)).join(' · ')}</p>
      </section>}
    </div>
    {status === 'conflict' ? <p className='dialog-error' role='alert'>{t('settings:viewers.duplicate')}</p>
      : <p className='modal-description'>{t('settings:plugins.scope')}</p>}
    {error !== undefined && <p className='dialog-error' role='alert'>{pluginError(error, locale, pkg.locales)}</p>}
    <div className='plugin-review-buttons'>
      <button type='button' className='secondary-button' disabled={busy} onClick={close}>{t('common:confirmDialog.cancel')}</button>
      {available && <button type='button' className='secondary-button' disabled={busy || failed || loading} onClick={() => { void submit(false); }}>{t('settings:plugins.onlyInstall')}</button>}
      {(available || status === 'disabled') && <button type='button' className='primary-button' disabled={busy || failed || loading || !setEnabled}
        onClick={() => { void submit(true); }}>{busy ? t('app:workspace.loading') : available ? t('settings:plugins.installEnable') : t('settings:plugins.enable')}</button>}
      {manage && (status === 'active' || status === 'conflict') && <button type='button' className='primary-button'
        onClick={() => { close(); manage(canConfigure ? id : undefined); }}>{canConfigure ? t('app:workspace.setting') : t('settings:plugins.manage')}</button>}
    </div>
  </Dialog>;
}
