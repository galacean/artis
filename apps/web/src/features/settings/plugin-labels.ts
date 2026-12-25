import { pluginText } from '@galacean/artis-app-protocol';
import type { PluginField, PluginLocales, PluginManifest } from '@galacean/artis-app-protocol';
import { translate as t } from '../../shared/i18n';

export function pluginLabel(plugin: PluginManifest, locale: string): string {
  return pluginText(plugin.locales, locale, plugin.labelKey, plugin.label);
}

export function localizedField(field: PluginField, locales: PluginLocales | undefined, locale: string): PluginField {
  const title = pluginText(locales, locale, field.titleKey, field.title);
  const description = pluginText(locales, locale, field.descriptionKey, field.description ?? '');

  if (field.type !== 'select') { return { ...field, title, description }; }

  return {
    ...field, title, description,
    options: field.options.map(option => ({ ...option, label: pluginText(locales, locale, option.labelKey, option.label) })),
  };
}

export function pluginError(reason: unknown, locale: string, locales?: PluginLocales): string {
  const code = reason && typeof reason === 'object' && 'code' in reason ? reason.code : undefined;

  switch (code) {
    case 'PLUGIN_SETTINGS_CONFLICT': return t('settings:plugins.conflict');
    case 'PLUGIN_SETTINGS_INVALID': return t('settings:plugins.badSetting');
    case 'PLUGIN_UNKNOWN': return t('settings:plugins.inactive');
    case 'PLUGIN_DUPLICATE': return t('settings:viewers.duplicate');
    case 'INVALID_PLUGIN_PACKAGE': return t('settings:plugins.invalid');
  }
  const message = reason instanceof Error ? reason.message : String(reason);

  return typeof code === 'string' ? pluginText(locales, locale, 'errors.' + code, message) : message;
}
