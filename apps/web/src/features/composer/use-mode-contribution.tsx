import { useState } from 'react';
import { composerFields, pluginText, validSetting } from '@galacean/artis-app-protocol';
import type { PluginValue, PluginValues } from '@galacean/artis-app-protocol';
import { ToolbarIconMenu, ToolbarSelect } from '../../components/ui';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { usePlugins } from '../../shared/plugins';
import { composerCatalog } from './task-types';
import type { ModeContribution } from './task-types';

export function useModeContribution(selected: string, slots: Record<string, ModeContribution>, active: boolean, conversationId?: string) {
  const locale = useLocale();
  const { catalog, settings, loading } = usePlugins();
  const menu = composerCatalog(catalog);
  const mode = menu.find(selected);
  const { plugin, id } = mode;
  const scope = JSON.stringify([settings?.projectId, conversationId]);
  const [drafts, setDrafts] = useState(() => ({ scope, values: new Map<string, PluginValues>() }));
  const identity = plugin?.userPackage?.fingerprint ?? id;
  const draft = drafts.scope === scope ? drafts.values.get(identity) : undefined;

  // Keep separate unsent choices for each enabled installation in the current conversation.
  if (drafts.scope !== scope) {
    setDrafts({ scope, values: new Map() });
  } else if (drafts.values.size) {
    const enabled = new Set(catalog.enabled.map(entry => entry.userPackage?.fingerprint ?? entry.id));
    const retained = new Map([...drafts.values].filter(([key]) => enabled.has(key)));

    if (retained.size !== drafts.values.size) { setDrafts({ scope, values: retained }); }
  }
  const reset = () => setDrafts(current => {
    if (!draft || current.scope !== scope || current.values.get(identity) !== draft) { return current; }
    const next = new Map(current.values);

    next.delete(identity);

    return { scope, values: next };
  });
  const slot: ModeContribution = Object.hasOwn(slots, id) ? slots[id] : {};
  const manifest = plugin ?? catalog.enabled.find(item => item.id === id);
  const needsConfig = plugin?.composerMode
    ? plugin.composerMode.controls.some(control => 'configKey' in control)
    : !!manifest?.config;
  const waiting = needsConfig && manifest && settings && !settings.ready(manifest);

  if ((loading && selected !== 'agent') || waiting) {
    const controls = waiting && settings?.loadFailed
      ? <button className='secondary-button' type='button' onClick={() => { void settings.refresh().catch(() => undefined); }}>{t('common:locale.retry')}</button>
      : <span className='composer-feedback' role='status'>{t('app:workspace.loading')}</span>;

    return { ...menu, mode, controls, preferences: undefined, valid: false, reset };
  }
  if (!plugin?.composerMode) { return { ...menu, mode, ...slot, valid: slot.ready ?? true, reset }; }
  const message = (key: string | undefined, fallback: string) => pluginText(plugin.locales, locale, key, fallback);
  const fields = composerFields(plugin.composerMode, plugin.config);
  const values: PluginValues = {};
  let valid = true;
  const controls = fields.map(({ key, field, icons, linked }) => {
    const title = message(field.titleKey, field.title);
    const initial = linked ? settings?.resolved[id]?.[key] : undefined;
    const value = draft?.[key] ?? initial ?? field.default;
    const change = (next: PluginValue) => setDrafts(previous => {
      const updated = new Map(previous.values);

      updated.set(identity, { ...updated.get(identity), [key]: next });

      return { scope, values: updated };
    });

    values[key] = value;
    const ok = validSetting(field, value);

    valid &&= ok;
    if (field.type === 'select') {
      const options = field.options.map(option => ({ value: option.value, label: message(option.labelKey, option.label) }));

      return icons
        ? <ToolbarIconMenu key={key} ariaLabel={title} value={String(value)} options={options.map((option, i) => ({ ...option, icon: icons[i] }))} disabled={active} onChange={change} />
        : <ToolbarSelect key={key} ariaLabel={title} value={String(value)} options={options} disabled={active} onChange={change} />;
    }

    return <label key={key} title={title}>
      <span>{title}</span>
      {field.type === 'boolean'
        ? <input type='checkbox' disabled={active} checked={value === true} onChange={event => change(event.target.checked)} />
        : <input type='number' disabled={active} value={String(value)} min={field.min} max={field.max} step={field.step ?? 'any'} aria-invalid={!ok}
          onChange={event => change(event.target.value === '' ? '' : event.target.valueAsNumber)} />}
    </label>;
  });

  return {
    ...menu, mode, valid, reset, preferences: { [id]: values },
    controls: controls.length > 0 && <div className='composer-plugin-controls' key={identity}>{controls}</div>,
  };
}
