import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { DocumentContext, DocumentView } from '@galacean/artis-app-client/renderer';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { PDFDocumentProxy } from 'pdfjs-dist';
type SheetView = {
  sheets: string[];
  sheet: number;
  start: number;
  total: number;
  columns: number;
  rows: {
    number: number;
    cells: {
      text: string;
      bold: boolean;
      color?: string;
      background?: string;
      align?: 'left' | 'right' | 'center';
    }[];
  }[];
  error?: string;
};
function PDFReader({ url, options }: {
  url: string;
  options: ReaderOptions;
}): React.JSX.Element {
  const [pdf, setPDF] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string>();
  const [text, setText] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    let canceled = false;

    void import('pdfjs-dist').then(lib => {
      if (canceled) {
        return;
      }
      if (!options.pdfWorkerUrl) {
        throw new Error('PDF worker URL is not configured by the host.');
      }
      lib.GlobalWorkerOptions.workerSrc = options.pdfWorkerUrl;
      const task = lib.getDocument({ url, cMapUrl: `${options.pdfAssetsUrl ?? '/pdfjs/'}cmaps/`, cMapPacked: true, standardFontDataUrl: `${options.pdfAssetsUrl ?? '/pdfjs/'}standard_fonts/`, wasmUrl: `${options.pdfAssetsUrl ?? '/pdfjs/'}wasm/` });

      dispose = () => { void task.destroy(); };
      void task.promise.then(value => {
        if (!canceled) {
          setPDF(value);
        }
      }).catch(caught => {
        if (!canceled) {
          setError(String(caught));
        }
      });
    }).catch(caught => {
      if (!canceled) {
        setError(String(caught));
      }
    });

    return () => { canceled = true; dispose?.(); };
  }, [url, options]);
  useEffect(() => {
    if (!pdf || !canvas.current) {
      return;
    }
    let canceled = false;
    let task: {
      cancel(): void;
    } | undefined;

    void pdf.getPage(page).then(async value => {
      if (canceled || !canvas.current) {
        return;
      }
      const element = canvas.current;
      const fit = Math.min(1.5, Math.max(0.2, (window.innerWidth - 32) / value.getViewport({ scale: 1 }).width));
      const viewport = value.getViewport({ scale: fit * zoom });
      const ratio = Math.min(2, devicePixelRatio);

      element.width = Math.ceil(viewport.width * ratio);
      element.height = Math.ceil(viewport.height * ratio);
      element.style.width = `${viewport.width}px`;
      element.style.height = `${viewport.height}px`;
      const rendering = value.render({ canvas: element, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });

      task = rendering;
      await rendering.promise;
      const content = await value.getTextContent();

      if (!canceled) {
        setText(content.items.flatMap(item => 'str' in item ? [item.str] : []).join(' '));
      }
    }).catch(caught => {
      if (!canceled) {
        setError(String(caught));
      }
    });

    return () => { canceled = true; task?.cancel(); };
  }, [pdf, page, zoom]);

  return <><div className='reader-toolbar'><button disabled={page <= 1} onClick={() => setPage(value => value - 1)}>上一页</button><span aria-label='PDF 页码'>{page} / {pdf?.numPages ?? '…'}</span><button disabled={!pdf || page >= pdf.numPages} onClick={() => setPage(value => value + 1)}>下一页</button><button onClick={() => setZoom(value => Math.max(0.25, value - 0.25))}>缩小</button><button onClick={() => setZoom(value => Math.min(3, value + 0.25))}>放大</button></div>{error && <p role='alert'>{error}</p>}<div className='pdf-page'><canvas ref={canvas} aria-label='PDF 页面' /><p className='reader-accessible' aria-label='PDF 页面文字'>{text}</p></div></>;
}
function SheetReader({ url }: {
  url: string;
}): React.JSX.Element {
  const [view, setView] = useState<SheetView>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const worker = useRef<Worker | undefined>(undefined);

  useEffect(() => {
    const abort = new AbortController();
    const current = new Worker(new URL('./spreadsheet-worker.js', import.meta.url), { type: 'module' });

    worker.current = current;
    current.onmessage = (event: MessageEvent<SheetView>) => {
      if (event.data.error) {
        setError(event.data.error);
      } else {
        setView(event.data);
      }
      setBusy(false);
    };
    current.onerror = () => { setError('工作簿读取失败，请下载原文件查看。'); setBusy(false); };
    void fetch(url, { signal: abort.signal }).then(async response => {
      if (!response.ok) {
        throw new Error('无法读取工作簿');
      }
      const bytes = await response.arrayBuffer();

      if (bytes.byteLength > 16 * 1024 * 1024) {
        throw new Error('工作簿过大，请下载原文件查看。');
      }
      current.postMessage({ bytes }, [bytes]);
    }).catch(caught => {
      if (!abort.signal.aborted) {
        setError(String(caught));
      }
    });

    return () => { abort.abort(); current.terminate(); worker.current = undefined; };
  }, [url]);
  const read = (sheet: number, start: number): void => { setBusy(true); worker.current?.postMessage({ sheet, start }); };

  return <>{error ? <p role='alert'>{error}</p> : !view ? <p>正在读取工作簿…</p> : <>
    <div className='reader-toolbar'><select aria-label='工作表' value={view.sheet} disabled={busy} onChange={event => read(Number(event.target.value), 1)}>{view.sheets.map((name, index) => <option key={index} value={index}>{name}</option>)}</select><button disabled={busy || view.start <= 1} onClick={() => read(view.sheet, view.start - 100)}>上一段</button><span>{view.start}—{Math.min(view.total, view.start + 99)} / {view.total} 行</span><button disabled={busy || view.start + 100 > view.total} onClick={() => read(view.sheet, view.start + 100)}>下一段</button></div>
    <div className='sheet-scroll'><table aria-label='工作表内容'><thead><tr><th>#</th>{Array.from({ length: view.columns }, (_, index) => <th key={index}>{index + 1}</th>)}</tr></thead><tbody>{view.rows.map(row => <tr key={row.number}><th>{row.number}</th>{row.cells.map((cell, index) => <td key={index} style={{ fontWeight: cell.bold ? 700 : undefined, color: cell.color, background: cell.background, textAlign: cell.align }}>{cell.text}</td>)}</tr>)}</tbody></table></div><p className='reader-caption'>只读 · 每次显示 100 行、最多 50 列 · 公式显示文件中保存的结果</p>
  </>}</>;
}
function MarkdownReader({ context }: {
  context: DocumentContext;
}): React.JSX.Element {
  const { document, resources } = context;
  const [source, setSource] = useState('');
  const [error, setError] = useState<string>();
  const resolve = (value: string, image: boolean): string => {
    if (!image && /^https?:\/\//.test(value)) {
      return value;
    }
    try {
      const path = decodeURIComponent(new URL(value, `https://document.invalid/${document.entry}`).pathname.slice(1));

      return document.files.some(file => file.path === path) ? resources.url(path) : '';
    } catch {
      return '';
    }
  };

  useEffect(() => {
    const abort = new AbortController();

    void resources.readText(document.entry, abort.signal).then(text => {
      if (text.length > 2 * 1024 * 1024) {
        throw new Error('文档过大，请下载原文件查看。');
      }
      setSource(text);
    }).catch(caught => {
      if (!abort.signal.aborted) {
        setError(String(caught));
      }
    });

    return () => abort.abort();
  }, [resources, document.entry]);

  return error ? <p role='alert'>{error}</p> : <article className='markdown-reader'><ReactMarkdown remarkPlugins={[remarkGfm]} urlTransform={value => value} components={{ img: ({ src, alt }) => <img src={resolve(typeof src === 'string' ? src : '', true)} alt={alt} loading='lazy' />, a: ({ href, children }) => <a href={resolve(href ?? '', false)} target='_blank' rel='noreferrer'>{children}</a> }}>{source}</ReactMarkdown></article>;
}
export type ReaderOptions = {
  pdfWorkerUrl?: string;
  pdfAssetsUrl?: string;
};
export function reactReader(context: DocumentContext, kind: 'pdf' | 'spreadsheet' | 'markdown', options: ReaderOptions): DocumentView {
  return {
    kind: 'dom', mount: container => {
      const target = container.ownerDocument.createElement('div');

      target.style.cssText = 'width:100%;height:100%';
      container.append(target);
      const root = createRoot(target);
      const url = context.resources.url(context.document.entry);

      root.render(<main className='document-viewer'>
        {kind === 'pdf' ? <PDFReader url={url} options={options} /> : kind === 'spreadsheet' ? <SheetReader url={url} /> : <MarkdownReader context={context} />}
      </main>);

      return () => { target.remove(); queueMicrotask(() => root.unmount()); };
    },
  };
}
