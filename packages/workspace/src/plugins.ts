import { WorkspaceError } from './protocol.js';

/** The plugin provides the plugin's ability data to the workspace, and the plugin's code is executed by the host. */
export type WorkspacePlugin = {
  id: string;
  version: string;
  instructions?: string;
  settings?: Record<string, string | number | boolean>;
  views: {
    type: string;
    entryTypes: string[];
    example?: string;
    /** JSON arrays with an ordered list of in-package paths, e.g. slides[].src. */
    resources?: { list: string; path: string; mediaTypes: string[] };
  }[];
};

/** Check the naming format of the documentation view, where the plugin and view names are separated by a dot. */
export const viewTypePattern = /^[a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9-]{0,63}$/;

/** Retrieve the list of available plugins for the workspace. */
export function workspacePlugins(input: unknown): WorkspacePlugin[] {
  const ids = new Set<string>();
  const views = new Set<string>();
  const error = (): never => { throw new WorkspaceError('PLUGIN_INVALID', 'Invalid workspace plugin catalog.'); };
  const strings = (value: unknown): boolean => Array.isArray(value) && value.length > 0 && value.every(entry => typeof entry === 'string' && entry.length <= 160);

  if (!Array.isArray(input) || input.length > 128) { return error(); }

  return (input as WorkspacePlugin[]).map(plugin => {
    if (!plugin || typeof plugin.id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(plugin.id)
        || !/^[\w.+-]{1,64}$/.test(plugin.version) || typeof plugin.version !== 'string' || ids.has(plugin.id)
        || (plugin.instructions !== undefined && (typeof plugin.instructions !== 'string' || plugin.instructions.length > 4096))
        || !Array.isArray(plugin.views)) { return error(); }
    ids.add(plugin.id);
    for (const view of plugin.views) {
      if (!view || !viewTypePattern.test(view.type) || !view.type.startsWith(plugin.id + '.') || views.has(view.type)
          || !strings(view.entryTypes) || (view.example !== undefined && typeof view.example !== 'string')) { return error(); }
      if (view.resources && (!strings(view.resources.mediaTypes) || ![view.resources.list, view.resources.path].every(key => typeof key === 'string' && /^[a-zA-Z][a-zA-Z0-9_]*$/.test(key)))) { return error(); }
      views.add(view.type);
    }

    return { id: plugin.id, version: plugin.version, instructions: plugin.instructions, views: plugin.views };
  });
}
