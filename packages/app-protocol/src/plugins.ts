/** The version of the interface used when the host is compatible with the plugin. */
export const PLUGIN_API_VERSION = 1 as const;

/** The plugin's serialization capability declaration. The executable entry point is registered by the host separately. */
export interface PluginManifest {
  apiVersion: typeof PLUGIN_API_VERSION;
  id: string;
  version: string;
  label: string;
  labelKey?: string;
  description?: string;
  descriptionKey?: string;
  locales?: import('./plugin-locales').PluginLocales;
  config?: import('./plugin-config').PluginConfig;
  composerMode?: import('./plugin-composer').PluginComposerMode;
  userPackage?: { fingerprint: string; renderers: import('./extensions').RendererDescriptor[] };
  dependsOn?: string[];
  views: {
    type: string;
    entryTypes: string[];
    example?: string;
    resources?: { list: string; path: string; mediaTypes: string[] };
  }[];
  instructions?: string;
  skills?: string[];
  creativeScenario?: { factKeys: string[] };
  tools?: { name: string; scopes: string[] }[];
}

/** Host provides an available plugin directory to the client. */
export type PluginCatalog = { revision: number; enabled: PluginManifest[]; installed: PluginManifest[] };

/** Check the plugin list collection to ensure compliance with registration requirements. Throw an exception when conflicts are detected. */
export function validatePlugins(plugins: readonly PluginManifest[]): void {
  const ids = new Set<string>();
  const types = new Set<string>();

  for (const plugin of plugins) {
    if (plugin.apiVersion !== PLUGIN_API_VERSION || !/^[a-z][a-z0-9-]{0,63}$/.test(plugin.id)
       || !plugin.version || !plugin.label || ids.has(plugin.id)) { throw new Error('Invalid or duplicate plugin: ' + plugin.id); }
    ids.add(plugin.id);
    for (const view of plugin.views) {
      if (!view.type.startsWith(plugin.id + '.') || !/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(view.type)
          || types.has(view.type) || !view.entryTypes.length) { throw new Error('Invalid or duplicate view: ' + view.type); }
      types.add(view.type);
    }
  }
  const resolved = new Set<string>();
  const visit = (id: string, stack: string[]): void => {
    if (resolved.has(id)) { return; }
    const plugin = plugins.find(entry => entry.id === id);

    if (!plugin || stack.includes(id)) { throw new Error('Missing or circular plugin dependency: ' + id); }
    for (const dep of plugin.dependsOn ?? []) { visit(dep, [...stack, id]); }
    resolved.add(id);
  };

  for (const id of ids) { visit(id, []); }
}

/** View that does not require installing an original plugin to read and does not save the service end path, executable reader, or remote URL. */
export interface PublishedView {
  id: string;
  revision: number;
  contentHash: string;
  type: string;
  formatVersion: number;
  title: string;
  entry: string;
  mediaType: string;
  files: { path: string; hash: string; size: number }[];
  metadata?: Record<string, unknown>;
}
