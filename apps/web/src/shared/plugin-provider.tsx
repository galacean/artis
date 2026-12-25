import type { DocumentRendererPlugin } from '@galacean/artis-app-client/renderer';
import type { PluginValues } from '@galacean/artis-app-protocol';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocale } from './i18n/react';
import { usePluginSettings } from './plugin-settings';
import { workspaceDocumentRegistry, forgetRenderer } from '../features/code-workspace/document-open-with';
import { packageRenderer } from '../features/code-workspace/plugin-package';
import { Plugins, enabledEntries, empty } from './plugins';
import { AppClient } from './api/app-client';

function configured(renderer: DocumentRendererPlugin, config: PluginValues | undefined): DocumentRendererPlugin {
  if (!config) { return renderer; }

  return {
    ...renderer,
    async load() {
      const view = await renderer.load();

      return {
        render: context => view.render({ ...context, config }),
        ...(view.editor ? { editor: (context: import('@galacean/artis-app-client/renderer').DocumentEditorContext) => view.editor!({ ...context, config }) } : {}),
      };
    },
  };
}

export function PluginProvider({ children, projectId }: { children: ReactNode; projectId?: string }) {
  const locale = useLocale();
  const client = useMemo(() => new AppClient(), []);
  const [catalog, setCatalog] = useState(empty);
  const sequence = useRef(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const settings = usePluginSettings(client, projectId, catalog);
  const renderers = useMemo(() => [
    ...enabledEntries(catalog).flatMap(entry => (entry.renderers ?? []).map(renderer => ({ renderer, id: entry.manifest.id }))),
    ...catalog.enabled.flatMap(plugin => plugin.userPackage?.renderers.map(entry => ({
      renderer: packageRenderer(client, plugin.id, plugin.version, entry, locale, plugin.locales), id: plugin.id,
    })) ?? []),
  ], [catalog, client, locale]);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      const current = ++sequence.current;

      try {
        const next = await client.getPlugins(controller.signal);

        if (current === sequence.current && !controller.signal.aborted) {
          setStatus('ready');
          setCatalog(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
        }
      } catch {
        if (current === sequence.current && !controller.signal.aborted) { setStatus('failed'); }
      }
    };
    const poll = () => { if (!document.hidden) { void refresh(); } };

    void refresh();
    const timer = window.setInterval(poll, 10000);

    window.addEventListener('focus', poll);

    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', poll); };
  }, [client]);

  // Changing an unrelated plugin should not remount an open reader.
  const registered = useRef(new Map<string, { release(): void; signature: string }>());

  useEffect(() => {
    const releases = registered.current;

    return () => {
      for (const { release } of releases.values()) { release(); }
      releases.clear();
    };
  }, []);
  useEffect(() => {
    const current = new Set<string>();

    for (const { renderer, id } of renderers) {
      const config = settings.resolved[id];
      const signature = JSON.stringify([config, renderer.source === 'third-party' ? locale : undefined]);
      const previous = registered.current.get(renderer.id);

      current.add(renderer.id);
      if (previous?.signature === signature) { continue; }
      previous?.release();
      registered.current.set(renderer.id, { signature, release: workspaceDocumentRegistry.register(configured(renderer, config)) });
    }
    for (const [id, entry] of registered.current) {
      if (!current.has(id)) {
        entry.release();
        registered.current.delete(id);
      }
    }
  }, [renderers, settings.resolved, locale]);

  function update(next: typeof empty) {
    sequence.current++;
    setCatalog(next);
    setStatus('ready');
  }

  const value = {
    settings, catalog,
    loading: status === 'loading',
    failed: status === 'failed',
    installPlugin: (pkg: import('@galacean/artis-app-protocol').PluginPackage) => client.installPlugin(pkg).then(update),
    removePlugin: async (id: string) => {
      const next = await client.removePlugin(id);

      update(next);
      for (const entry of catalog.installed.find(plugin => plugin.id === id)?.userPackage?.renderers ?? []) {
        forgetRenderer(id + '.' + entry.id + '.' + entry.hash);
      }
    },
    setEnabled: (id: string, enabled: boolean, expectedFingerprint?: string) => client.setPluginEnabled(id, enabled, expectedFingerprint).then(update),
  };

  return <Plugins.Provider value={value}>{children}</Plugins.Provider>;
}
