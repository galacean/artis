import type { CanvasActionProvider } from '@galacean/artis-plugins/web';
import { createContext, useContext } from 'react';
import type { PluginCatalog, PluginManifest } from '@galacean/artis-app-protocol';
import type { DocumentRendererPlugin } from '@galacean/artis-app-client/renderer';
import { designComposer } from '../features/plugins/design-composer';
import { designActionHost } from '../features/canvas/design-action-host';
import { extensions } from './extensions';
import type { TaskType } from '../features/composer/task-types';
import type { StaticTranslationKey } from './i18n';

export interface WebPlugin {
  manifest: PluginManifest;
  composerModes?: readonly TaskType[];
  examples?: readonly { id: string; labelKey: StaticTranslationKey; promptKey: StaticTranslationKey; taskTypeId: string }[];
  canvasActions?: CanvasActionProvider;
  renderers?: readonly DocumentRendererPlugin[];
}

export const shipped: readonly WebPlugin[] = extensions?.plugins.officialWebPlugins(designActionHost, designComposer!) ?? [];
export const empty: PluginCatalog = { revision: 0, enabled: [], installed: [] };
type PluginState = {
  settings?: ReturnType<typeof import('./plugin-settings').usePluginSettings>;
  catalog: PluginCatalog;
  loading?: boolean;
  failed?: boolean;
  installPlugin?: (pkg: import('@galacean/artis-app-protocol').PluginPackage) => Promise<void>;
  removePlugin?: (id: string) => Promise<void>;
  setEnabled?: (id: string, enabled: boolean, expectedFingerprint?: string) => Promise<void>;
};

export function matchingEntry(plugin: PluginManifest): WebPlugin | undefined {
  return shipped.find(({ manifest }) => manifest.id === plugin.id && manifest.version === plugin.version && manifest.apiVersion === plugin.apiVersion);
}

export const Plugins = createContext<PluginState>({ catalog: { ...empty, enabled: shipped.map(entry => entry.manifest) } });

export function usePlugins() { return useContext(Plugins); }
export function enabledEntries(catalog: PluginCatalog): WebPlugin[] {
  return catalog.enabled.flatMap(plugin => matchingEntry(plugin) ?? []);
}
export function usePlugin(id: string) {
  return usePlugins().catalog.enabled.some(plugin => plugin.id === id && matchingEntry(plugin) !== undefined);
}
