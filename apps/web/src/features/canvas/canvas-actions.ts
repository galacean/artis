import type { ItemSchema } from '@galacean/artis';
import type { CanvasAction, CanvasActionPlacement } from '@galacean/artis-plugins/web';
import { useEffect, useRef, useState } from 'react';
import { enabledEntries, usePlugins } from '../../shared/plugins';
import type { WebPlugin } from '../../shared/plugins';
import { translate as t } from '../../shared/i18n';
import { workspaceDocumentContext } from '../code-workspace/document-card';
import { triggerDownload } from './canvas-export-service';

type ScopedAction = CanvasAction & { pluginId: string };

export function actionsFor(entries: readonly WebPlugin[], item: ItemSchema, placement: CanvasActionPlacement): ScopedAction[] {
  const actions = new Map<string, ScopedAction>();

  for (const entry of entries) {
    for (const action of entry.canvasActions?.(item) ?? []) {
      const id = entry.manifest.id + '/' + action.id;

      if (action.placements.includes(placement) && !actions.has(id)) { actions.set(id, { ...action, id, pluginId: entry.manifest.id }); }
    }
  }

  return [...actions.values()];
}

async function preview(load: () => Promise<Blob>, signal: AbortSignal) {
  const popup = window.open('about:blank', '_blank');

  if (!popup) { throw new Error(t('canvas:canvasElementToolbar.browserBlocksNewWindowsAllowThisSite')); }
  popup.opener = null;
  try {
    const file = await load();

    signal.throwIfAborted();
    if (popup.closed) { return; }
    const url = URL.createObjectURL(file);

    popup.location.replace(url);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    popup.close();
    throw error;
  }
}

export function useCanvasActions(projectId: string | undefined, item: ItemSchema | undefined, placement: CanvasActionPlacement, dismiss?: () => void) {
  const { catalog, settings } = usePlugins();
  const actions = projectId && item ? actionsFor(enabledEntries(catalog), item, placement) : [];
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const pending = useRef<AbortController | null>(null);
  const ids = actions.map(action => action.id).join(',');

  useEffect(() => {
    setError(undefined);
    setBusy(undefined);

    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [projectId, item?.id, ids]);

  async function run(action: ScopedAction) {
    if (!projectId || !item || pending.current) { return; }
    const controller = new AbortController();
    const { signal } = controller;

    pending.current = controller;
    setBusy(action.id);
    setError(undefined);
    try {
      await action.run({
        projectId, item, signal, config: settings?.resolved[action.pluginId] ?? {},
        document: () => ({ ...workspaceDocumentContext(projectId, item), signal }),
        download: (name, file) => { if (!signal.aborted) { triggerDownload(name, file); } },
        preview: load => preview(load, signal),
      });
      if (!signal.aborted) { dismiss?.(); }
    } catch (caught) {
      if (!signal.aborted) { setError(caught instanceof Error ? caught.message : String(caught)); }
    } finally {
      if (pending.current === controller) { pending.current = null; setBusy(undefined); }
    }
  }

  return {
    direct: actions.filter(action => !action.group),
    exports: actions.filter(action => action.group === 'export'),
    busy, error, run,
  };
}
