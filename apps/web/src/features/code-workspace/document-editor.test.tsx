// @vitest-environment jsdom
import { uiDesign } from '@galacean/artis-plugins/web';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Plugins, empty } from '../../shared/plugins';
import { WorkspaceDocumentEditor } from './document-editor';

vi.mock('../../shared/api/service-connection', async () => {
  const { AppTransport } = await import('@galacean/artis-app-client');

  return { createAppTransport: () => new AppTransport({ baseURL: 'https://example.test/service' }) };
});

const snapshot = { revision: 0, epoch: 1, contentHash: 'package', entry: 'output/page.md',
  files: [{ path: 'output/page.md', sha256: 'a'.repeat(64), text: 'Saved' }] };

it('keeps edited Markdown when a newer version prevents saving and never writes a declaration', async () => {
  const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => init?.method === 'POST'
    ? Response.json({ message: '文件已被其他人修改。' }, { status: 409 }) : Response.json(snapshot));

  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetch);
  const root = createRoot(document.createElement('div'));

  try {
    const hash = 'a'.repeat(64);
    const resource = { path: 'output/page.md', hash, mediaType: 'text/markdown', size: 14 };
    const item = { id: 'page', extension: { artisWorkspace: { source: resource.path, mediaType: resource.mediaType, resources: [resource] } } };

    await act(async () => root.render(<WorkspaceDocumentEditor projectId='P' item={item} onClose={vi.fn()} />));
    expect(fetch.mock.calls[0][0]).toBe('https://example.test/service/v1/projects/P/items/page/document/sources');
    const editor = document.querySelector<HTMLTextAreaElement>('textarea')!;

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor, '<h1>My draft</h1>');
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const save = [...document.querySelectorAll('button')].find(button => button.textContent === '保存文件')!;

    await act(async () => save.click());
    expect(editor.value).toBe('<h1>My draft</h1>');
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('文件已被其他人修改');
    const write = fetch.mock.calls.find(([, init]) => init?.method === 'POST')!;

    expect(write[0]).toBe('https://example.test/service/v1/projects/P/items/page/document/edits');
    expect(JSON.parse(String(write[1]?.body))).toMatchObject({ expectedRevision: 0, expectedHash: 'package', epoch: 1, changes: [{ kind: 'source', file: 'output/page.md', sha256: hash, text: '<h1>My draft</h1>' }] });
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); }
});

it('retains a dirty plugin draft while disabled and requires confirmation to discard', async () => {
  const fetch = vi.fn(async () => Response.json(snapshot));
  const root = createRoot(document.createElement('div'));
  const hash = 'a'.repeat(64);
  const resource = { path: 'output/page.md', hash, mediaType: 'text/markdown', size: 5 };
  const item = { id: 'page', extension: { artisWorkspace: { viewType: 'ui-design.prototype', source: resource.path, mediaType: resource.mediaType, resources: [resource] } } };
  const close = vi.fn();
  const render = (enabled: boolean) => <Plugins.Provider value={{ catalog: { ...empty, enabled: enabled ? [uiDesign] : [] } }}>
    <WorkspaceDocumentEditor projectId='P' item={item} onClose={close} />
  </Plugins.Provider>;

  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(async () => root.render(render(true)));
    const editor = document.querySelector('textarea')!;
    const save = document.querySelector<HTMLButtonElement>('.document-editor-toolbar .primary-button')!;

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor, 'Draft');
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => root.render(render(false)));
    expect(editor.value).toBe('Draft');
    expect(editor.readOnly).toBe(true);
    expect(save.disabled).toBe(true);
    act(() => root.render(render(true)));
    expect(editor.value).toBe('Draft');
    expect(save.disabled).toBe(false);
    expect(fetch).toHaveBeenCalledOnce();
    act(() => document.querySelector<HTMLButtonElement>('.document-editor .modal-close-button')!.click());
    expect(close).not.toHaveBeenCalled();
    expect(document.querySelector('[role=alertdialog]')).toBeTruthy();
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(close).not.toHaveBeenCalled();
    expect(editor.value).toBe('Draft');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
