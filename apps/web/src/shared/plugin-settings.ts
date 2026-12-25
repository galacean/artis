import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { validSetting, canonicalSerialize, pluginOverrides, resolvePluginConfig } from '@galacean/artis-app-protocol';
import type {
  PluginConfig,
  PluginCatalog,
  PluginManifest,
  PluginSettings,
  PluginSettingsUpdate,
  PluginValues,
} from '@galacean/artis-app-protocol';
import type { AppClient } from './api/app-client';

type Settings = Record<string, PluginSettings>;
type Resolved = Record<string, PluginValues>;
const empty: Settings = {};

const personalPrefix = 'artis.plugin-settings:';

function userKey(namespace: string, identity: string, field: string) {
  return `${personalPrefix}${namespace}:${identity}:${field}`;
}

export function readPersonal(namespace: string, config: PluginConfig, identity: string): PluginValues {
  const values: PluginValues = {};

  for (const [key, field] of Object.entries(config)) {
    if (field.scope !== 'user') { continue; }
    try {
      const raw = localStorage.getItem(userKey(namespace, identity, key));
      const value: unknown = raw === null ? undefined : JSON.parse(raw);

      if (validSetting(field, value)) { values[key] = value; }
    } catch { /* An unavailable or malformed preference only affects this field. */ }
  }

  return values;
}

/** One storage key per field means concurrent edits to distinct controls never replace each other. */
export function writePersonal(namespace: string, config: PluginConfig, identity: string, initial: PluginValues, draft: PluginValues): boolean {
  let changed = false;

  for (const [key, field] of Object.entries(config)) {
    const value = draft[key];

    if (field.scope !== 'user' || value === initial[key] || !validSetting(field, value)) { continue; }
    const target = userKey(namespace, identity, key);

    if (value === field.default) { localStorage.removeItem(target); } else { localStorage.setItem(target, JSON.stringify(value)); }
    changed = true;
  }

  return changed;
}

export function usePluginSettings(client: AppClient, projectId: string | undefined, catalog: PluginCatalog) {
  const [state, setState] = useState<{ projectId?: string; records: Settings }>({ records: empty });
  const [loadFailed, setLoadFailed] = useState(false);
  const [generation, setGeneration] = useState(0);
  const sequence = useRef(0);
  const records = state.projectId === projectId ? state.records : empty;

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const request = ++sequence.current;
    const next = await client.getPluginSettings(projectId, signal).catch(error => {
      if (request === sequence.current && !signal?.aborted) { setLoadFailed(true); }
      throw error;
    });

    if (request !== sequence.current || signal?.aborted) { return; }
    setLoadFailed(false);
    setState(previous => previous.projectId === projectId && JSON.stringify(previous.records) === JSON.stringify(next)
      ? previous : { projectId, records: next });
  }, [client, projectId]);

  useEffect(() => {
    if (!catalog.enabled.some(plugin => plugin.config)) { return; }
    const controller = new AbortController();
    const poll = () => { if (!document.hidden) { void refresh(controller.signal).catch(() => undefined); } };
    const storage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith(personalPrefix)) { setGeneration(value => value + 1); }
    };

    poll();
    const timer = window.setInterval(poll, 10000);

    window.addEventListener('focus', poll);
    window.addEventListener('storage', storage);
    window.addEventListener('artis:project-restored', poll);

    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', poll);
      window.removeEventListener('storage', storage);
      window.removeEventListener('artis:project-restored', poll);
    };
  }, [refresh, catalog]);

  const resolved = useMemo(() => {
    const result: Resolved = {};

    for (const plugin of catalog.enabled) {
      if (!plugin.config) { continue; }
      const identity = plugin.userPackage?.fingerprint ?? 'official:' + plugin.id;
      const current = records[plugin.id];

      result[plugin.id] = resolvePluginConfig(plugin.config, current?.identity === identity ? current : undefined, readPersonal(client.transport.namespace, plugin.config, identity));
    }

    return result;
  }, [client, catalog, records, generation]);

  const save = async (manifest: PluginManifest, base: PluginSettings, initial: PluginValues, values: PluginValues) => {
    const config = manifest.config!;
    const update: PluginSettingsUpdate = { identity: base.identity };
    // Project forms edit only explicit project choices. Preserve service defaults for those keys.
    const scoped = (scope: 'project' | 'service') => {
      const patch: PluginValues = {};

      for (const [key, field] of Object.entries(config)) {
        if (scope === 'service' && field.scope === 'project' && base.project) {
          if (Object.hasOwn(base.service.values, key)) { patch[key] = base.service.values[key]; }
          continue;
        }
        if ((field.scope === scope || (scope === 'service' && field.scope === 'project')) && Object.hasOwn(values, key)) {
          patch[key] = values[key];
        }
      }

      return pluginOverrides(config, scope, patch);
    };

    for (const scope of ['service', 'project'] as const) {
      const before = base[scope];

      if (!before) { continue; }
      const next = scoped(scope);

      if (canonicalSerialize(before.values) !== canonicalSerialize(next)) { update[scope] = { revision: before.revision, values: next }; }
    }

    if (update.project || update.service) {
      const next = await client.updatePluginSettings(manifest.id, update, projectId);

      sequence.current++;
      setState(current => current.projectId === projectId ? { projectId, records: { ...current.records, [manifest.id]: next } } : current);
    }
    if (writePersonal(client.transport.namespace, config, base.identity, initial, values)) {
      setGeneration(value => value + 1);
    }
  };

  const ready = (plugin: PluginManifest) => records[plugin.id]?.identity === (plugin.userPackage?.fingerprint ?? 'official:' + plugin.id);

  return { projectId, records, resolved, save, refresh, ready, loadFailed, options: (id: string, signal: AbortSignal) =>
    client.getPluginOptions(id, projectId, signal) };
}
