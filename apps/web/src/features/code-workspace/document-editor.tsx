import { useEffect, useLayoutEffect, useState, useRef, useSyncExternalStore } from 'react';
import type { ItemSchema } from '@galacean/artis';
import { createProjectDocumentResources, mountDocumentView } from '@galacean/artis-app-client/renderer';
import type { DocumentSources, DocumentEditHost } from '@galacean/artis-app-client/renderer';
import { usePlugins } from '../../shared/plugins';
import { ConfirmDialog } from '../../components/confirm-dialog';
import { workspaceDocumentContext } from './document-card';
import { workspaceDocumentRegistry as registry } from './document-open-with';
import { AppClient } from '../../shared/api/app-client';
import { Dialog, DialogTitle, ModalCloseButton } from '../../components/dialog';
import { FieldSelect } from '../../components/ui';
import { translate as t, useLocale } from '../../shared/i18n/react';
import './document-editor.css';
export function WorkspaceDocumentEditor({ projectId, item, onClose }: {
  projectId: string;
  item: Pick<ItemSchema, 'id' | 'name' | 'extension'>;
  onClose(): void;
}): React.JSX.Element {
  useLocale();
  // Freeze the opening snapshot. Live canvas updates must never replace an in-progress draft.
  const [access] = useState(() => {
    let readOnly = false;
    const listeners = new Set<() => void>();

    return {
      subscribe(listener: () => void) {
 listeners.add(listener);

 return () => listeners.delete(listener);
},
      getSnapshot: () => readOnly,
      update(value: boolean) {
        readOnly = value;
        for (const listener of listeners) { listener(); }
      },
    };
  });
  const [session] = useState(() => {
    const client = new AppClient();
    const context = workspaceDocumentContext(projectId, item);
    const id = item.id!;
    const selected = registry.editor(context.document);
    const verify = <T extends { revision: number }>(result: T, revision: number): T => {
      if (result.revision !== revision) { throw new Error(t('app:documentEditor.stale')); }

      return result;
    };
    const host: DocumentEditHost = {
      resources: document => createProjectDocumentResources(client, projectId, document),
      sources: async (revision, signal) => verify(await client.getDocumentSources(projectId, id, signal), revision),
      document: async (revision, signal) => verify(await client.getDocument(projectId, id, signal), revision),
      latest: signal => client.getDocument(projectId, id, signal),
      commit: async request => {
        if (access.getSnapshot()) { throw new Error(t('app:documentEditor.pluginDisabled')); }

        return client.editDocument(projectId, id, request);
      },
    };

    return { context, host, editor: selected };
  });
  const { context, host, editor } = session;
  const [fallback, setFallback] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const { catalog } = usePlugins();
  const container = useRef<HTMLDivElement>(null);
  const registered = useSyncExternalStore(subscribe, () => !editor || registry.candidates(context.document).some(entry => entry.id === editor.id));
  const unavailable = Boolean(context.document.viewType && !catalog.enabled.some(manifest =>
    manifest.views.some(view => view.type === context.document.viewType))) || Boolean(editor && !fallback && !registered);

  useLayoutEffect(() => {
    access.update(unavailable);
  }, [access, unavailable]);

  useEffect(() => {
    const target = container.current;

    if (!editor || !target || fallback) { return; }
    const controller = new AbortController();
    const { signal } = controller;
    let dispose: (() => void) | undefined;

    void registry.implementation(editor).then(async implementation => {
      if (signal.aborted) { return; }
      if (!implementation.editor) {
        setFallback(true);

        return;
      }
      const view = await implementation.editor({ ...context, host, signal, readOnly: access, onDirty: setDirty, onBusy: setBusy });

      if (signal.aborted) { return; }
      dispose = await mountDocumentView(target, view);
      if (signal.aborted) { dispose(); }
    }).catch(() => { if (!signal.aborted) { setFallback(true); } });

    return () => { controller.abort(); dispose?.(); };
  }, [context, host, editor, fallback, access]);
  const requestClose = () => {
    if (busy) { return; }
    if (dirty) { setConfirmClose(true); } else { onClose(); }
  };

  useEffect(() => {
    if (!dirty) { return; }
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };

    window.addEventListener('beforeunload', warn);

    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  return <Dialog className='document-editor' onClose={busy || confirmClose ? undefined : requestClose} closeOnEscape={!confirmClose} ariaLabelledBy='document-editor-title'>
    <DialogTitle id='document-editor-title'>{item.name ?? t('app:documentEditor.title')}</DialogTitle>
    <ModalCloseButton onClose={requestClose} disabled={busy} />
    {editor && !fallback
      ? <div ref={container} aria-disabled={unavailable} className='document-editor-view' />
      : <SourceEditor host={host} revision={context.document.revision} unavailable={unavailable} onDirty={setDirty} onBusy={setBusy} />}
    {unavailable && <p className='modal-description' role='status'>{t('app:documentEditor.pluginDisabled')}</p>}
    {confirmClose && <ConfirmDialog title={t('app:documentEditor.discardTitle')} description={t('app:documentEditor.discardHint')}
      confirmText={t('app:documentEditor.discard')} onCancel={() => setConfirmClose(false)} onConfirm={onClose} />}
  </Dialog>;
}

const subscribe = (listener: () => void) => registry.subscribe(listener);

function SourceEditor({ host, revision, unavailable, onDirty, onBusy }: {
  host: DocumentEditHost;
  revision: number;
  unavailable: boolean;
  onDirty(value: boolean): void;
  onBusy(value: boolean): void;
}): React.JSX.Element {
  const [sources, setSources] = useState<DocumentSources>();
  const [selected, setSelected] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const files = sources?.files ?? [];
  const file = files.find(file => file.path === selected);
  const dirty = !!file && file.text !== text;
  const loading = !sources;

  useEffect(() => {
    const controller = new AbortController();

    void host.sources(revision, controller.signal).then(result => {
      if (controller.signal.aborted) { return; }
      const entry = result.files.find(file => file.path === result.entry) ?? result.files[0];

      setSources(result);
      setSelected(entry.path);
      setText(entry.text);
    }).catch(cause => { if (!controller.signal.aborted) { setError(String(cause)); } });

    return () => controller.abort();
  }, [host, revision]);

  const save = async (): Promise<void> => {
    if (!sources || !file || busy || unavailable || !dirty) { return; }
    setBusy(true);
    onBusy(true);
    setError('');
    try {
      const result = await host.commit({
        expectedRevision: sources.revision, expectedHash: sources.contentHash, epoch: sources.epoch, clientRequestId: crypto.randomUUID(),
        changes: [{ kind: 'source', file: file.path, sha256: file.sha256, text }],
      });
      const next = await host.sources(result.revision);

      setSources(next);
      onDirty(false);
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
      onBusy(false);
    }
  };

  return <>
    <div className='document-editor-toolbar'><FieldSelect ariaLabel={t('app:documentEditor.file')} disabled={busy || loading || dirty} value={selected ?? ''} options={files.map(file => ({ value: file.path, label: file.path }))} onChange={value => { setSelected(value); setText(files.find(entry => entry.path === value)!.text); setSaved(false); }} /><button className='primary-button' disabled={busy || loading || unavailable || !file || !dirty} onClick={() => { void save(); }}>{t('app:documentEditor.save')}</button></div>
    <label className='document-editor-source'>{selected}<textarea dir='ltr' aria-label={t('app:documentEditor.content')} disabled={busy || loading} readOnly={unavailable} value={text} onChange={event => { setText(event.target.value); onDirty(event.target.value !== file?.text); setSaved(false); }} /></label>
    {error && <p role='alert' className='dialog-error'>{error}</p>}{saved && <p role='status' className='modal-description'>{t('app:documentEditor.saved')}</p>}
  </>;
}
