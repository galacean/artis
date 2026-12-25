import { useEffect, useState } from 'react';
import { resolvePluginConfig, validSetting } from '@galacean/artis-app-protocol';
import type {
  PluginManifest,
  PluginOptions,
  PluginValues,
  PluginField,
  PluginValue,
} from '@galacean/artis-app-protocol';
import { localizedField, pluginError, pluginLabel } from './plugin-labels';
import { Icon } from '../../components/icon';
import { FieldSelect, Switch } from '../../components/ui';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { usePlugins } from '../../shared/plugins';
import { SettingsCard, SettingsGroup, SettingsRow } from './settings-card';

function Field({ field, value, options, onChange }: {
  field: PluginField;
  value: PluginValue;
  options?: PluginOptions[string];
  onChange(value: PluginValue): void;
}) {
  if (field.type === 'boolean') {
    return <Switch ariaLabel={field.title} checked={value === true} onChange={onChange} />;
  }
  if (field.type === 'select' || options) {
    const choices = field.type === 'select' ? field.options : [{ value: '', label: t('settings:plugins.default') }, ...options ?? []];

    return <FieldSelect ariaLabel={field.title} value={String(value)} options={choices} onChange={onChange} />;
  }
  if (field.type === 'number') {
    return <input className='plugin-config-input' type='number' aria-label={field.title} min={field.min} max={field.max}
      step={field.step ?? 'any'} required value={String(value)} onChange={event => onChange(event.target.value === '' ? '' : event.target.valueAsNumber)} />;
  }

  return <input className='plugin-config-input' type='text' aria-label={field.title} maxLength={512}
    value={String(value)} onChange={event => onChange(event.target.value)} />;
}

export function PluginConfigForm({ manifest, close }: { manifest: PluginManifest; close(): void }) {
  const locale = useLocale();
  const { settings } = usePlugins();
  const [base] = useState(() => settings!.records[manifest.id]);
  const [initial] = useState(() => settings!.resolved[manifest.id]);
  const config = manifest.config!;
  const fields = Object.entries(config);
  const inherited = resolvePluginConfig(config, { service: base.service });
  const [draft, setDraft] = useState<PluginValues>(() => {
    if (!base.project) { return initial; }

    return { ...Object.fromEntries(fields.filter(([, field]) => field.scope !== 'project').map(([key]) => [key, initial[key]])), ...base.project.values };
  });
  const reset = (key: string) => setDraft(current => {
    const next = { ...current };

    delete next[key];

    return next;
  });
  const [options, setOptions] = useState<PluginOptions>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [load] = useState(() => settings!.options);

  useEffect(() => {
    const controller = new AbortController();

    void load(manifest.id, controller.signal).then(result => {
      if (!controller.signal.aborted) { setOptions(result); }
    }).catch(reason => { if (!controller.signal.aborted) { setError(reason); } });

    return () => controller.abort();
  }, [manifest.id, load]);

  const valueFor = (key: string) => draft[key] ?? inherited[key];
  const valid = fields.every(([key, field]) => validSetting(field, valueFor(key)));
  const save = async () => {
    if (!settings || !valid || busy) { return; }
    setBusy(true);
    setError(undefined);
    try {
      await settings.save(manifest, base, initial, draft);
      close();
    } catch (reason) {
      setError(reason);
      void settings.refresh().catch(() => undefined);
    } finally { setBusy(false); }
  };
  const scopes = [
    ['user', t('settings:plugins.personal')],
    ['project', t('settings:plugins.project')],
    ['service', t('settings:plugins.service')],
  ] as const;

  return <form className='settings-body plugin-config' data-plugin-config={manifest.id} onSubmit={event => {
    event.preventDefault();
    void save();
  }}>
    <h3>{pluginLabel(manifest, locale)}</h3>
    {options && scopes.map(([scope, label]) => {
      const entries = fields.filter(([, field]) => (field.scope === 'project' && !base.project ? 'service' : field.scope) === scope)
        .map(([key, field]) => [key, localizedField(field, manifest.locales, locale)] as const);

      return entries.length > 0 && <SettingsGroup key={scope} title={label}>
        <SettingsCard>
          {entries.map(([key, field]) => {
            const project = scope === 'project';
            const overridden = project && Object.hasOwn(draft, key);
            const description = [field.description, project && !overridden && t('settings:plugins.inherited')].filter(Boolean).join(' · ');
            const label = t('settings:plugins.inherit', { name: field.title });

            return <SettingsRow key={key} field={field.type !== 'boolean'} title={field.title} description={description}>
              <Field field={field} value={valueFor(key)} options={options[key]} onChange={value => setDraft(current => ({ ...current, [key]: value }))} />
              {overridden && <button className='settings-icon-button' type='button' title={label} aria-label={label} onClick={() => reset(key)}>
                <Icon name='undo' size={16} />
              </button>}
            </SettingsRow>;
          })}
        </SettingsCard>
      </SettingsGroup>;
    })}
    {error !== undefined && <p className='settings-inline-message is-error' role='alert'>{pluginError(error, locale, manifest.locales)}</p>}
    <div className='plugin-config-footer'>
      <button type='button' className='secondary-button' disabled={busy || !options}
        onClick={() => setDraft(Object.fromEntries(fields
          .filter(([, field]) => !base.project || field.scope !== 'project')
          .map(([key, field]) => [key, field.default])))}>{t('settings:openWith.reset')}</button>
      <button type='button' className='secondary-button' disabled={busy} onClick={close}>{t('common:confirmDialog.cancel')}</button>
      <button type='submit' className='primary-button' disabled={busy || !options || !valid}>{t('projects:renameProjectDialog.save')}</button>
    </div>
  </form>;
}
