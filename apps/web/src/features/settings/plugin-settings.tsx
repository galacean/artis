import { pluginText } from '@galacean/artis-app-protocol';
import { useState, useRef } from 'react';
import { pluginLabel, pluginError } from './plugin-labels';
import { PluginConfigForm } from './plugin-config-form';
import { Icon } from '../../components/icon';
import { PluginReview } from './plugin-review';
import { identifyPackage, readPluginPackage, UnbundledViewerError } from '../code-workspace/plugin-package';
import type { ReviewedPackage } from '../code-workspace/plugin-package';
import { Switch } from '../../components/ui';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { matchingEntry, usePlugins } from '../../shared/plugins';
import { SettingsCard, SettingsGroup, SettingsRow } from './settings-card';

export function PluginSettings({ initialPlugin }: { initialPlugin?: string } = {}): React.JSX.Element {
  const locale = useLocale();
  const [editing, setEditing] = useState(initialPlugin);
  const { settings, catalog, setEnabled, installPlugin, removePlugin, loading, failed } = usePlugins();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<ReviewedPackage>();
  const [installing, setInstalling] = useState(false);
  const [url, setUrl] = useState('');
  const upload = useRef<HTMLInputElement>(null);
  const run = async (operation: () => Promise<void>) => {
    setSaving(true);
    setError('');
    try { await operation(); } catch (reason) { setError(pluginError(reason, locale)); } finally { setSaving(false); }
  };

  const inspect = (input: File | string) => run(async () => {
    try { setPending(await identifyPackage(await readPluginPackage(input))); } catch (cause) {
      throw new Error(cause instanceof UnbundledViewerError ? t('settings:viewers.unbundled') : t('settings:plugins.invalid'), { cause });
    }
  });

  const selected = catalog.enabled.find(plugin => plugin.id === editing && plugin.config);

  if (selected && settings?.records[selected.id]) {
    return <PluginConfigForm key={selected.id} manifest={selected} close={() => setEditing(undefined)} />;
  }

  return <div className='settings-body'>
    {installPlugin && !installing && <div className='plugin-add'>
      <button className='secondary-button' type='button' disabled={saving || failed} onClick={() => setInstalling(true)}>
        {t('settings:plugins.install')}
      </button>
    </div>}
    {installPlugin && installing && !pending && <div className='viewer-actions'>
      <button type='button' className='secondary-button' disabled={saving || failed}
        onClick={() => upload.current?.click()}>{t('settings:plugins.open')}</button>
      <input type='file' ref={upload} hidden accept='.json,application/json' onChange={event => {
        const file = event.target.files?.[0];

        event.target.value = '';
        if (file) { void inspect(file); }
      }} />
      <input type='url' dir='ltr' aria-label={t('settings:plugins.url')} placeholder='https://…/name.artis-plugin.json'
        value={url} disabled={saving} onChange={event => setUrl(event.target.value)} />
      <button type='button' className='secondary-button' disabled={saving || failed || !url.trim()}
        onClick={() => { void inspect(url.trim()); }}>{t('settings:viewers.inspect')}</button>
      <button type='button' className='secondary-button' disabled={saving} onClick={() => { setError(''); setUrl(''); setInstalling(false); }}>{t('common:confirmDialog.cancel')}</button>
    </div>}
    {pending && installPlugin && <PluginReview source={pending} close={() => {
      setPending(undefined);
      setUrl('');
      setInstalling(false);
    }} />}
    {loading && <p role='status'>{t('chat:chatLog.loading')}</p>}
    {failed && <p role='alert'>{t('trace:sessionTracePage.loadingFailed')}</p>}
    {error && <p className='settings-inline-message' role='alert'>{error}</p>}
    {!failed && !loading && !catalog.installed.length && <p role='status'>{t('settings:plugins.empty')}</p>}
    {[true, false].map(user => {
      const group = catalog.installed.filter(plugin => Boolean(plugin.userPackage) === user);

      return group.length > 0 && <SettingsGroup key={String(user)} title={user ? t('settings:plugins.user') : t('settings:openWith.official')} description={user ? undefined : t('settings:plugins.scope')}>
        <SettingsCard>
          {group.map(plugin => {
            const entry = matchingEntry(plugin);
            const enabled = catalog.enabled.some(active => active.id === plugin.id);
            const label = pluginLabel(plugin, locale);
            const description = plugin.userPackage || entry
              ? pluginText(plugin.locales, locale, plugin.descriptionKey, plugin.description ?? '')
              : t('settings:plugins.unavailable');

            const capabilities = plugin.userPackage && [
              ...(plugin.skills?.length ? ['Skill'] : []),
              ...plugin.userPackage.renderers.map(renderer => pluginText(plugin.locales, locale, renderer.nameKey, renderer.name)),
            ].join(' · ');

            return <SettingsRow key={plugin.id} title={label} description={capabilities ? description + ' · ' + capabilities : description}>
              {enabled && plugin.config && settings &&
                <button type='button' className='settings-icon-button' data-plugin-settings={plugin.id}
                  aria-label={t('settings:plugins.configure', { name: label })} disabled={!settings.records[plugin.id] || saving}
                  onClick={() => setEditing(plugin.id)}><Icon name='settings' size={16} /></button>}
              {user && removePlugin && !enabled && <button type='button' className='secondary-button settings-danger' disabled={saving}
                onClick={() => { void run(() => removePlugin(plugin.id)); }}>{t('settings:viewers.remove')}</button>}
              <Switch ariaLabel={label} checked={enabled} disabled={!setEnabled || saving || failed || (!user && !entry && !enabled)}
                onChange={checked => {
                  if (setEnabled) { void run(() => setEnabled(plugin.id, checked)); }
                }} />
            </SettingsRow>;
          })}
        </SettingsCard>
      </SettingsGroup>;
    })}
  </div>;
}
