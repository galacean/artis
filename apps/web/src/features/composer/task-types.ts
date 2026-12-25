import type { ReactNode } from 'react';
import { pluginText } from '@galacean/artis-app-protocol';
import type { PluginCatalog, PluginManifest, PluginValues } from '@galacean/artis-app-protocol';
import { enabledEntries } from '../../shared/plugins';
import { translate as t, getLocale } from '../../shared/i18n';
import type { StaticTranslationKey } from '../../shared/i18n';
import type { IconName } from '../../components/icon';

export type ComposerMode = string;
export type ModeContribution = { ready?: boolean; controls?: ReactNode; preferences?: Record<string, unknown> };

export type TaskType = {
  id: ComposerMode;
  HomeMode?: React.ComponentType<{ selected: string; defaults?: PluginValues; children(slot: ModeContribution): ReactNode }>;
  labelKey: StaticTranslationKey;
  icon: IconName;
  descriptionKey: StaticTranslationKey;
  placeholderKey?: StaticTranslationKey;
}

export const DEFAULT_TASK_TYPE_ID = 'agent';
const agent: TaskType = {
  id: DEFAULT_TASK_TYPE_ID, labelKey: 'composer:taskTypes.agent', icon: 'robot', descriptionKey: 'composer:taskTypes.suitableForVarietyOfCreativeNeeds',
};

type Mode = {
  id: string;
  label: string;
  icon: IconName;
  description: string;
  placeholder?: string;
  plugin?: PluginManifest;
};

export function composerCatalog(catalog: PluginCatalog) {
  const entries = enabledEntries(catalog);
  const modes: Mode[] = [agent, ...entries.flatMap(entry => entry.composerModes ?? [])].map(type => ({
    id: type.id, label: t(type.labelKey), icon: type.icon, description: t(type.descriptionKey),
    placeholder: type.placeholderKey && t(type.placeholderKey),
  }));

  for (const plugin of catalog.enabled) {
    const mode = plugin.composerMode;

    if (!mode) { continue; }
    const message = (key: string | undefined, fallback: string) => pluginText(plugin.locales, getLocale(), key, fallback);

    modes.push({
      id: plugin.id, icon: mode.icon, label: message(mode.labelKey, mode.label),
      description: message(plugin.descriptionKey, plugin.description ?? ''),
      placeholder: message(mode.placeholderKey, mode.placeholder ?? ''), plugin,
    });
  }
  const find = (id: string) => modes.find(mode => mode.id === id) ?? modes[0];
  const examples = entries.flatMap(entry => entry.examples ?? []).filter(example => find(example.taskTypeId).id === example.taskTypeId);

  return { modes, find, examples };
}
