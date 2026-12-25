import type { DocumentRendererPlugin } from '@galacean/artis-app-client/renderer';
/** The resource addresses for loading the PDF viewer, fonts, and character mappings are provided. */
export type BuiltinRendererOptions = {
  /** Enable PDF reading by providing the URL of the PDF.js Worker script. */
  pdfWorkerUrl?: string;
  /** The font, character mapping table, and root directory of the WASM file, ending with a slash by default, is /pdfjs/. */
  pdfAssetsUrl?: string;
};
/** Create a list of built-in document renderers. The host may choose to register some plugins, or combine them with custom renderers. */
export function createBuiltinDocumentRenderers(options: BuiltinRendererOptions = {}): DocumentRendererPlugin[] {
  return [
    {
      id: 'builtin.html', version: '0.0.1', label: 'HTML 网页', target: 'document', source: 'builtin', mediaTypes: ['text/html'], extensions: ['.html', '.htm'], priority: 100, capabilities: { read: true, edit: true, toolbar: true }, load: async () => {
        const { htmlDocumentView } = await import('./html.js');

        return { render: htmlDocumentView, editor: async context => (await import('./html-editor.js')).htmlEditorView(context) };
      },
    },
    {
      id: 'builtin.model3d', version: '0.0.1', label: '3D', target: 'document', source: 'official',
      mediaTypes: ['model/gltf-binary', 'model/gltf+json'], extensions: ['.glb', '.gltf'],
      priority: 100, capabilities: { read: true, edit: false, toolbar: true },
      load: async () => ({ render: (await import('./model.js')).modelDocumentView }),
    },
    ...(['pdf', 'spreadsheet', 'markdown'] as const).map(kind => ({
      id: `builtin.${kind}`, version: '0.0.1', label: kind === 'pdf' ? 'PDF 阅读' : kind === 'spreadsheet' ? 'Excel 工作表' : 'Markdown', target: 'document', source: 'official',
      mediaTypes: [kind === 'pdf' ? 'application/pdf' : kind === 'spreadsheet' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/markdown'],
      extensions: [kind === 'pdf' ? '.pdf' : kind === 'spreadsheet' ? '.xlsx' : '.md'], priority: 100, capabilities: { read: true, edit: false, toolbar: true },
      load: async () => {
        const { reactReader } = await import('./readers.js');

        return { render: context => reactReader(context, kind, options) };
      },
    } satisfies DocumentRendererPlugin)),
    { id: 'builtin.image', version: '0.0.1', label: '图片', target: 'document', source: 'builtin', mediaTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'], priority: 100, capabilities: { read: true, edit: false }, load: async () => ({ render: context => ({ kind: 'image', url: context.resources.url(context.document.entry) }) }) },
    { id: 'builtin.video', version: '0.0.1', label: '视频', target: 'document', source: 'builtin', mediaTypes: ['video/mp4', 'video/webm'], priority: 100, capabilities: { read: true, edit: false }, load: async () => ({ render: context => ({ kind: 'video', url: context.resources.url(context.document.entry) }) }) },
    {
      id: 'builtin.audio', version: '0.0.1', label: '音频', target: 'document', source: 'builtin', mediaTypes: ['audio/mpeg', 'audio/wav', 'audio/ogg'], priority: 100, capabilities: { read: true, edit: false }, load: async () => ({
        render: context => ({
          kind: 'dom', mount: container => {
            const audio = container.ownerDocument.createElement('audio');

            audio.controls = true;
            audio.src = context.resources.url(context.document.entry);
            audio.style.cssText = 'width:100%;margin:24px 0';
            container.append(audio);

            return () => { audio.pause(); audio.remove(); };
          },
        }),
      }),
    },
    {
      id: 'builtin.text', version: '0.0.1', label: '文本', target: 'document', source: 'builtin',
      mediaTypes: ['text/plain', 'text/csv', 'text/tab-separated-values', 'application/json', 'text/markdown', 'text/html'],
      extensions: ['.txt', '.csv', '.tsv', '.json', '.md', '.html', '.htm'],
      priority: 50, capabilities: { read: true, edit: false }, load: async () => ({
        render: async context => {
          if ((context.document.files.find(file => file.path === context.document.entry)?.size ?? 0) > 2 * 1024 * 1024) {
            throw new Error('文本过大，请下载后查看。');
          }
          const text = await context.resources.readText(context.document.entry, context.signal);

          return {
            kind: 'dom', mount: container => {
              const pre = container.ownerDocument.createElement('pre');

              pre.textContent = text;
              pre.style.cssText = 'padding:20px;white-space:pre-wrap;overflow-wrap:anywhere';
              container.append(pre);

              return () => pre.remove();
            },
          };
        },
      }),
    },
  ];
}
