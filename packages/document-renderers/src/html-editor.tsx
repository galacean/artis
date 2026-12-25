import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { DocumentEditorContext, DocumentEditRequest, DocumentSources, DocumentView } from '@galacean/artis-app-client/renderer';
import { createRoot } from 'react-dom/client';
import { htmlFileView } from './html.js';
import { buildHTMLPreview } from './html-preview';
const writable = { getSnapshot: () => false, subscribe: () => () => {} };

function HTMLEditor({ context }: {
  context: DocumentEditorContext;
}): React.JSX.Element {
  const access = context.readOnly ?? writable;
  const readOnly = useSyncExternalStore(access.subscribe, access.getSnapshot);
  const zh = !context.locale || context.locale.startsWith('zh');
  const reference = context.document;
  const [sources, setSources] = useState<DocumentSources>();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [file, setFile] = useState('');
  const [mode, setMode] = useState<'source' | 'element'>('source');
  const [preview, setPreview] = useState('');
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState<string>();
  const [selector, setSelector] = useState('');
  const [text, setText] = useState<string>();
  const [color, setColor] = useState('');
  const [fontSize, setFontSize] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [conflict, setConflict] = useState(false);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    context.onBusy?.(busy);

    return () => context.onBusy?.(false);
  }, [context, busy]);
  const frame = useRef<HTMLIFrameElement>(null);
  const token = useRef(crypto.randomUUID());
  const originalText = useRef<string | undefined>(undefined);
  const revision = useRef(reference.revision);
  const retry = useRef<{
    fingerprint: string;
    request: DocumentEditRequest;
  } | undefined>(undefined);

  useEffect(() => {
    const abort = new AbortController();

    setError(undefined);
    setLoading(true);
    void context.host.sources(revision.current, abort.signal).then(async result => {
      const document = await context.host.document(result.revision, abort.signal);
      const content = await htmlFileView({ ...context, document, resources: context.host.resources(document), signal: abort.signal });

      if (abort.signal.aborted) {
        return;
      }
      const html = buildHTMLPreview(content.entry, content.files, new URL(context.resources.url(context.document.entry), window.location.href).origin, token.current);

      if (document.contentHash !== result.contentHash || !result.files.some(value => value.path === result.entry)) {
        throw new Error(zh ? '入口文件已变化，请重新载入。' : 'The entry file changed. Reload to continue.');
      }
      setSources(result);
      setDrafts(Object.fromEntries(result.files.map(value => [value.path, value.text])));
      setFile(result.files.find(value => value.path === result.entry)?.path ?? result.files[0]?.path ?? '');
      setPreview(html);
      setSelector('');
      setText(undefined);
      setColor('');
      setFontSize('');
      setConflict(false);
      retry.current = undefined;
    }).catch(caught => {
      if (!abort.signal.aborted) {
        setError(String(caught));
      }
    }).finally(() => { if (!abort.signal.aborted) { setLoading(false); } });

    return () => abort.abort();
  }, [context, generation, zh]);
  const dirty = sources?.files.some(value => drafts[value.path] !== value.text) === true;
  const elementDirty = selector !== '' && (text !== originalText.current || color !== '' || fontSize !== '');

  useLayoutEffect(() => {
    const listener = (event: MessageEvent): void => {
      const value: unknown = event.data;

      if (dirty || elementDirty || loading || busy || event.source !== frame.current?.contentWindow || value === null || typeof value !== 'object') {
        return;
      }
      const data = value as Record<string, unknown>;

      if (data.token !== token.current || typeof data.selector !== 'string') {
        return;
      }
      originalText.current = typeof data.text === 'string' ? data.text : undefined;
      setSelector(data.selector);
      setText(originalText.current);
      setColor('');
      setFontSize('');
      setMode('element');
    };

    window.addEventListener('message', listener);

    return () => window.removeEventListener('message', listener);
  }, [dirty, elementDirty, loading, busy]);
  useEffect(() => {
    context.onDirty(dirty || elementDirty);

    return () => context.onDirty(false);
  }, [context, dirty, elementDirty]);
  const reload = async (): Promise<void> => {
    if ((dirty || elementDirty) && !window.confirm(zh ? '载入最新版本会替换当前草稿，是否继续？' : 'Replace your draft with the latest version?')) {
      return;
    }
    const head = await context.host.latest(context.signal);

    revision.current = head.revision;
    setGeneration(value => value + 1);
  };
  const save = async (): Promise<void> => {
    if (readOnly || !sources || busy) {
      return;
    }
    const changes: DocumentEditRequest['changes'] = mode === 'source' ? sources.files.filter(value => drafts[value.path] !== value.text).map(value => ({ kind: 'source', file: value.path, sha256: value.sha256, text: drafts[value.path] })) : [{
      kind: 'element', file: sources.entry,
      sha256: sources.files.find(value => value.path === sources.entry)!.sha256, selector, ...(text === originalText.current ? {} : { text }), styles: { ...(color ? { color } : {}), ...(fontSize ? { 'font-size': fontSize } : {}) },
    }];

    if (!changes.length) {
      return;
    }
    const fingerprint = JSON.stringify({ changes, revision: sources.revision, epoch: sources.epoch });

    if (retry.current?.fingerprint !== fingerprint) {
      retry.current = { fingerprint, request: { changes, expectedRevision: sources.revision, expectedHash: sources.contentHash, epoch: sources.epoch, clientRequestId: crypto.randomUUID() } };
    }
    setBusy(true);
    setError(undefined);
    setSaved(undefined);
    try {
      const value = await context.host.commit(retry.current.request);

      revision.current = value.revision;
      setSaved(zh ? `已保存为修订 ${value.revision}` : `Saved revision ${value.revision}`);
      setGeneration(value => value + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '保存失败');
      if (caught instanceof Error && 'status' in caught && caught.status === 409) {
        setConflict(true);
      }
    } finally {
      setBusy(false);
    }
  };

  return <section className='document-html-editor'>
    <p className='document-caption'>{zh ? '编辑源码，或点击静态预览中的元素来修改文字和样式。修改后请先保存再切换。' : 'Edit source or select an element in the static preview to edit text and styles. Save before switching.'}</p>
    <div className='document-editor-grid'>
      <section className='document-source-pane'>
        <div className='document-tabs'>
          <button disabled={busy || loading || elementDirty} aria-pressed={mode === 'source'} onClick={() => setMode('source')}>{zh ? '源文件' : 'Source'}</button>
          <button disabled={busy || loading || dirty} aria-pressed={mode === 'element'} onClick={() => setMode('element')}>{zh ? '元素编辑' : 'Element'}</button>
        </div>
        {mode === 'source' ? <>
          <div className='document-tabs document-source-files'>{sources?.files.map(value => <button key={value.path} title={value.path}
            aria-pressed={value.path === file} onClick={() => setFile(value.path)}>{value.path}{value.text !== drafts[value.path] ? ' *' : ''}</button>)}</div>
          <textarea dir='ltr' aria-label={zh ? '文件源码' : 'File source'} spellCheck={false} value={drafts[file] ?? ''} readOnly={readOnly} disabled={busy || loading || !sources}
            onChange={event => setDrafts(value => ({ ...value, [file]: event.target.value }))} />
        </> : <fieldset disabled={busy || loading || !selector} className='document-element-fields'>
          <small>{selector || (zh ? '点击预览中的元素。动态生成的内容无法回写。' : 'Select an element in the preview. Dynamic content cannot be edited.')}</small>
          <label>{zh ? '文字' : 'Text'}<textarea readOnly={readOnly} value={text ?? ''} disabled={text === undefined} onChange={event => setText(event.target.value)} /></label>
          <label>{zh ? '文字颜色' : 'Text color'}<input readOnly={readOnly} placeholder='#163f32' value={color} onChange={event => setColor(event.target.value)} /></label>
          <label>{zh ? '字号' : 'Font size'}<input readOnly={readOnly} placeholder='32px' value={fontSize} onChange={event => setFontSize(event.target.value)} /></label>
        </fieldset>}
      </section>
      {preview && <iframe key={sources?.contentHash} ref={frame} title={zh ? 'HTML 静态编辑预览' : 'Static HTML preview'} sandbox='allow-scripts' srcDoc={preview}
        style={{ pointerEvents: dirty || elementDirty || loading || busy ? 'none' : 'auto' }} />}
    </div>
    {saved && <p role='status' className='document-success'>{saved}</p>}
    {error && <p role='alert' className='dialog-error'>{error}</p>}
    <div className='document-footer'>
      <button className='secondary-button' disabled={readOnly || busy || loading} onClick={() => { void reload().catch(caught => setError(String(caught))); }}>{zh ? '载入最新版本' : 'Reload latest'}</button>
      <button className='primary-button' disabled={readOnly || busy || loading || !sources || conflict || !(dirty || elementDirty)} onClick={() => { void save(); }}>
        {busy ? (zh ? '正在保存…' : 'Saving…') : (zh ? '保存文档修改' : 'Save changes')}
      </button>
    </div>
  </section>;
}
export function htmlEditorView(context: DocumentEditorContext): DocumentView {
  return {
    kind: 'dom', mount: container => {
      const root = createRoot(container);

      root.render(<HTMLEditor context={context} />);

      return () => queueMicrotask(() => root.unmount());
    },
  };
}
