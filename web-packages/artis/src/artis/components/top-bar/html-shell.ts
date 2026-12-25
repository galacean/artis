import type { CardHTMLContent, CardHTMLContentCleanup, CardHTMLDOMRenderer, CardHTMLShellContent } from '@galacean/artis';

type ShellMode = 'mobile' | 'desktop'
type PreviewWindowOptions = {
  width?: number;
  height?: number;
  left?: number;
  top?: number;
}
type OpenPreviewWindow = () => Window | null
type HTMLPreviewSource = {
  kind: 'html';
  html: string;
} | {
  kind: 'dom';
  render: CardHTMLDOMRenderer;
  cleanup?: CardHTMLContentCleanup;
}
type DocumentFileUrlFactory = (rawPath: string, fromPath: string) => string

const MOBILE_PREVIEW_SIZE = { width: 430, height: 820 };
const DESKTOP_PREVIEW_SIZE = { width: 1120, height: 760 };

export function createMobilePreviewShell (): CardHTMLShellContent {
  return {
    kind: 'dom',
    render: (container, context) => mountPreviewShell(container, 'mobile', () => openHTMLContentPopupWindow(context.content, MOBILE_PREVIEW_SIZE)),
  };
}

export function createDesktopPreviewShell (): CardHTMLShellContent {
  return {
    kind: 'dom',
    render: (container, context) => mountPreviewShell(container, 'desktop', () => openHTMLContentPopupWindow(context.content, DESKTOP_PREVIEW_SIZE)),
  };
}

function mountPreviewShell (container: HTMLElement, mode: ShellMode, openPreviewWindow: () => Window | null) {
  if (mode === 'mobile') {
    return mountMobilePreviewShell(container, openPreviewWindow);
  }

  return mountDesktopPreviewShell(container, openPreviewWindow);
}

function mountMobilePreviewShell (container: HTMLElement, openPreviewWindow: OpenPreviewWindow) {
  const phone = document.createElement('div');
  const screen = document.createElement('div');
  const status = document.createElement('div');
  const notch = document.createElement('div');
  const content = document.createElement('div');
  const previewAction = createPreviewAction(openPreviewWindow);

  phone.className = 'artis-card-html-shell artis-card-html-shell-mobile';
  screen.className = 'artis-card-html-shell-mobile-screen';
  status.className = 'artis-card-html-shell-mobile-status';
  notch.className = 'artis-card-html-shell-mobile-notch';
  content.className = 'artis-card-html-shell-content';
  previewAction.dataset.artisHtmlShellInteractive = 'true';

  Object.assign(phone.style, {
    boxSizing: 'border-box',
    width: '100%',
    height: '100%',
    position: 'relative',
    padding: '14px',
    borderRadius: '36px',
    background: '#141820',
    boxShadow: 'inset 0 0 0 2px #293241, 0 22px 55px rgba(20, 24, 32, .28)',
  });
  Object.assign(screen.style, {
    boxSizing: 'border-box',
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    borderRadius: '26px',
    background: '#f7fafc',
  });
  Object.assign(status.style, {
    boxSizing: 'border-box',
    height: '34px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 18px',
    font: '700 12px/1 Inter, ui-sans-serif, system-ui, sans-serif',
    color: '#172033',
  });
  Object.assign(notch.style, {
    width: '82px',
    height: '20px',
    margin: '-34px auto 14px',
    borderRadius: '0 0 14px 14px',
    background: '#141820',
    flex: '0 0 auto',
  });
  Object.assign(content.style, {
    position: 'relative',
    flex: '1 1 auto',
    minHeight: '0',
    overflow: 'hidden',
  });

  const time = document.createElement('span');

  time.textContent = '9:41';
  const signal = document.createElement('span');

  signal.textContent = '5G 100%';
  status.append(time, signal);
  screen.append(status, notch, content);
  phone.append(screen, previewAction);
  container.appendChild(phone);

  return { contentContainer: content };
}

function mountDesktopPreviewShell (container: HTMLElement, openPreviewWindow: OpenPreviewWindow) {
  const desktop = document.createElement('div');
  const chrome = document.createElement('div');
  const traffic = document.createElement('div');
  const address = document.createElement('div');
  const toolbar = document.createElement('div');
  const content = document.createElement('div');
  const previewAction = createPreviewAction(openPreviewWindow);

  desktop.className = 'artis-card-html-shell artis-card-html-shell-desktop';
  chrome.className = 'artis-card-html-shell-desktop-chrome';
  traffic.className = 'artis-card-html-shell-desktop-traffic';
  address.className = 'artis-card-html-shell-desktop-address';
  toolbar.className = 'artis-card-html-shell-desktop-toolbar';
  content.className = 'artis-card-html-shell-content';
  previewAction.dataset.artisHtmlShellInteractive = 'true';

  Object.assign(desktop.style, {
    boxSizing: 'border-box',
    width: '100%',
    height: '100%',
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    border: '1px solid #b8c3d4',
    borderRadius: '16px',
    background: '#f8fafc',
    boxShadow: '0 22px 60px rgba(23, 32, 51, .18)',
  });
  Object.assign(chrome.style, {
    boxSizing: 'border-box',
    height: '46px',
    display: 'grid',
    gridTemplateColumns: '84px 1fr 116px',
    alignItems: 'center',
    gap: '12px',
    padding: '0 14px',
    borderBottom: '1px solid #d8e0eb',
    background: '#edf2f8',
    flex: '0 0 auto',
  });
  Object.assign(traffic.style, {
    display: 'flex',
    gap: '8px',
  });
  Object.assign(address.style, {
    minWidth: '0',
    height: '28px',
    display: 'flex',
    alignItems: 'center',
    padding: '0 12px',
    border: '1px solid #cbd5e1',
    borderRadius: '8px',
    background: '#ffffff',
    color: '#617086',
    font: '12px/1 Inter, ui-sans-serif, system-ui, sans-serif',
  });
  Object.assign(toolbar.style, {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '8px',
  });
  Object.assign(content.style, {
    position: 'relative',
    flex: '1 1 auto',
    minHeight: '0',
    overflow: 'hidden',
  })

  ;['#ff5f57', '#ffbd2e', '#28c840'].forEach(color => {
    const dot = document.createElement('span');

    Object.assign(dot.style, {
      width: '12px',
      height: '12px',
      borderRadius: '999px',
      background: color,
    });
    traffic.appendChild(dot);
  });
  address.textContent = 'https://prototype.local/preview';
  chrome.append(traffic, address, toolbar);
  desktop.append(chrome, content, previewAction);
  container.appendChild(desktop);

  return { contentContainer: content };
}

function createPreviewAction (openPreviewWindow: () => Window | null): HTMLDivElement {
  const action = document.createElement('div');
  const style = document.createElement('style');
  const button = createPreviewButton(openPreviewWindow);

  action.className = 'artis-card-html-shell-preview-action';
  button.className = 'artis-card-html-shell-preview-button';
  style.textContent = `
    .artis-card-html-shell-preview-action .artis-card-html-shell-preview-button {
      opacity: 0;
      transform: translateY(-4px);
    }
    .artis-card-html-shell-preview-action:hover .artis-card-html-shell-preview-button,
    .artis-card-html-shell-preview-action[data-artis-html-shell-interactive-active="true"] .artis-card-html-shell-preview-button {
      opacity: 1;
      transform: translateY(0);
    }
  `;

  action.append(style, button);

  Object.assign(action.style, {
    position: 'absolute',
    top: '10px',
    right: '10px',
    width: '64px',
    height: '40px',
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'flex-end',
    zIndex: '2',
  });

  return action;
}

function createPreviewButton (openPreviewWindow: () => Window | null): HTMLButtonElement {
  const button = document.createElement('button');

  button.type = 'button';
  button.textContent = 'Open';
  button.title = 'Open preview window';
  button.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    openPreviewWindow();
  });

  Object.assign(button.style, {
    height: '28px',
    minWidth: '54px',
    padding: '0 10px',
    border: '1px solid #cbd5e1',
    borderRadius: '7px',
    background: '#ffffff',
    color: '#172033',
    font: '700 11px/1 Inter, ui-sans-serif, system-ui, sans-serif',
    cursor: 'pointer',
    transition: 'opacity 120ms ease, transform 120ms ease',
    boxShadow: '0 8px 22px rgba(23, 32, 51, .18)',
  });

  return button;
}

function openHTMLContentPopupWindow (content: CardHTMLContent, options: PreviewWindowOptions): Window | null {
  const source = createHTMLPreviewSource(content);

  if (source.kind === 'html') {
    return openHTMLPopupDocument(source.html, options);
  }

  return openDOMPopupWindow(source.render, source.cleanup ?? noopCardHTMLContentCleanup, options);
}

function openHTMLPopupDocument (html: string, options: PreviewWindowOptions): Window | null {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const previewWindow = window.open(url, '_blank', createPopupWindowFeatures(options));

  if (previewWindow) {
    previewWindow.opener = null;
  }

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 30_000);

  return previewWindow;
}

const noopCardHTMLContentCleanup: CardHTMLContentCleanup = () => {
  // pass
};

function openDOMPopupWindow (render: CardHTMLDOMRenderer, cleanup: CardHTMLContentCleanup, options: PreviewWindowOptions): Window | null {
  const previewWindow = window.open('', '_blank', createPopupWindowFeatures(options));

  if (!previewWindow) {
    return null;
  }
  previewWindow.opener = null;

  const previewDocument = previewWindow.document;
  const style = previewDocument.createElement('style');

  style.textContent = 'html,body{width:100%;height:100%;margin:0;}*,*::before,*::after{box-sizing:border-box;}';
  previewDocument.head.replaceChildren(style);

  const root = previewDocument.createElement('div');

  root.id = 'artis-html-preview-root';
  previewDocument.body.replaceChildren(root);

  Object.assign(root.style, {
    width: '100%',
    minHeight: '100%',
  });
  render(root);
  previewWindow.addEventListener('beforeunload', () => {
    cleanup(root);
  }, { once: true });

  return previewWindow;
}

function createPopupWindowFeatures (options: PreviewWindowOptions): string {
  const width = Math.max(240, Math.round(options.width ?? 960));
  const height = Math.max(240, Math.round(options.height ?? 720));
  const left = Math.round(options.left ?? Math.max(0, window.screenX + (window.outerWidth - width) / 2));
  const top = Math.round(options.top ?? Math.max(0, window.screenY + (window.outerHeight - height) / 2));

  return [
    'popup=yes',
    'resizable=yes',
    'scrollbars=yes',
    `width=${width}`,
    `height=${height}`,
    `left=${left}`,
    `top=${top}`,
  ].join(',');
}

function createHTMLPreviewSource (content: CardHTMLContent): HTMLPreviewSource {
  switch (content.kind) {
    case 'inline':
      return {
        kind: 'html',
        html: withPreviewViewportStyle(content.html),
      };
    case 'document': {
      const files = normalizeDocumentFiles(content.files);
      const entry = normalizePath(content.entry);
      const createFileUrl = createDocumentFileUrlFactory(files);
      const entryHtml = files.get(entry) ?? '';

      return {
        kind: 'html',
        html: withPreviewViewportStyle(transformHTMLDocument(entry, entryHtml, createFileUrl)),
      };
    }
    case 'dom':
      return {
        kind: 'dom',
        render: content.render,
        cleanup: content.cleanup,
      };
  }
}

function withPreviewViewportStyle (html: string): string {
  const viewportStyle = '<style data-artis-html-preview>html,body{width:100%;height:100%;margin:0;}*,*::before,*::after{box-sizing:border-box;}</style>';

  if (/<head(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<head(\s[^>]*)?>/i, match => `${match}${viewportStyle}`);
  }

  if (/<html(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<html(\s[^>]*)?>/i, match => `${match}<head>${viewportStyle}</head>`);
  }

  return `<!doctype html><html><head>${viewportStyle}</head><body>${html}</body></html>`;
}

function normalizeDocumentFiles (files: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(files).map(([path, source]) => [normalizePath(path), source]));
}

function createDocumentFileUrlFactory (files: Map<string, string>): DocumentFileUrlFactory {
  const urlCache = new Map<string, string>();
  const resolving = new Set<string>();

  const createFileUrl: DocumentFileUrlFactory = (rawPath: string, fromPath: string): string => {
    const { path, suffix } = splitResourcePath(rawPath);
    const resolvedPath = resolvePath(path, fromPath);

    if (!files.has(resolvedPath)) {
      return rawPath;
    }

    let url = urlCache.get(resolvedPath);

    if (!url) {
      const source = files.get(resolvedPath) ?? '';
      const transformedSource = resolving.has(resolvedPath)
        ? source
        : transformDocumentFile(resolvedPath, source, createFileUrl, resolving);

      url = createDataUrl(transformedSource, getMimeType(resolvedPath));
      urlCache.set(resolvedPath, url);
    }

    return `${url}${suffix}`;
  };

  return createFileUrl;
}

function transformDocumentFile (
  path: string,
  source: string,
  createFileUrl: DocumentFileUrlFactory,
  resolving = new Set<string>(),
): string {
  resolving.add(path);
  try {
    if (path.endsWith('.css')) {
      return transformCSSDocument(path, source, createFileUrl);
    }
    if (path.endsWith('.js') || path.endsWith('.mjs')) {
      return transformJSDocument(path, source, createFileUrl);
    }
    if (path.endsWith('.html') || path.endsWith('.htm')) {
      return transformHTMLDocument(path, source, createFileUrl);
    }

    return source;
  } finally {
    resolving.delete(path);
  }
}

function transformHTMLDocument (
  path: string,
  source: string,
  createFileUrl: DocumentFileUrlFactory,
): string {
  return source
    .replace(/\b(src|href)=("|')([^"']+)\2/g, (match, attr: string, quote: string, url: string) => {
      if (!shouldRewriteResource(url)) {
        return match;
      }

      return `${attr}=${quote}${createFileUrl(url, path)}${quote}`;
    })
    .replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_match, attrs: string, css: string) => {
      return `<style${attrs}>${transformCSSDocument(path, css, createFileUrl)}</style>`;
    })
    .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (_match, attrs: string, js: string) => {
      return `<script${attrs}>${transformJSDocument(path, js, createFileUrl)}</script>`;
    });
}

function transformCSSDocument (
  path: string,
  source: string,
  createFileUrl: DocumentFileUrlFactory,
): string {
  return source
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, quote: string, url: string) => {
      if (!shouldRewriteResource(url)) {
        return match;
      }

      return `url(${quote}${createFileUrl(url, path)}${quote})`;
    })
    .replace(/@import\s+(?:url\()?(['"])([^'"]+)\1\)?/g, (match, quote: string, url: string) => {
      if (!shouldRewriteResource(url)) {
        return match;
      }

      return `@import ${quote}${createFileUrl(url, path)}${quote}`;
    });
}

function transformJSDocument (
  path: string,
  source: string,
  createFileUrl: DocumentFileUrlFactory,
): string {
  return source
    .replace(/\bfrom\s+(['"])([^'"]+)\1/g, (match, quote: string, url: string) => {
      if (!shouldRewriteResource(url)) {
        return match;
      }

      return `from ${quote}${createFileUrl(url, path)}${quote}`;
    })
    .replace(/\bimport\s+(['"])([^'"]+)\1/g, (match, quote: string, url: string) => {
      if (!shouldRewriteResource(url)) {
        return match;
      }

      return `import ${quote}${createFileUrl(url, path)}${quote}`;
    })
    .replace(/\bimport\(\s*(['"])([^'"]+)\1\s*\)/g, (match, quote: string, url: string) => {
      if (!shouldRewriteResource(url)) {
        return match;
      }

      return `import(${quote}${createFileUrl(url, path)}${quote})`;
    });
}

function normalizePath (path: string): string {
  const parts: string[] = [];

  path.split('/').forEach(part => {
    if (!part || part === '.') {
      return;
    }
    if (part === '..') {
      parts.pop();

      return;
    }
    parts.push(part);
  });

  return parts.join('/');
}

function dirname (path: string): string {
  const normalizedPath = normalizePath(path);
  const index = normalizedPath.lastIndexOf('/');

  return index >= 0 ? normalizedPath.slice(0, index) : '';
}

function resolvePath (path: string, fromPath: string): string {
  if (path.startsWith('/')) {
    return normalizePath(path);
  }

  return normalizePath(`${dirname(fromPath)}/${path}`);
}

function splitResourcePath (path: string): { path: string; suffix: string } {
  const match = /^([^?#]*)([?#].*)?$/.exec(path);

  return {
    path: match?.[1] ?? path,
    suffix: match?.[2] ?? '',
  };
}

function shouldRewriteResource (url: string): boolean {
  return !/^(?:[a-z][a-z\d+.-]*:|#|\/\/)/i.test(url);
}

function getMimeType (path: string): string {
  if (path.endsWith('.css')) {
    return 'text/css';
  }
  if (path.endsWith('.js') || path.endsWith('.mjs')) {
    return 'text/javascript';
  }
  if (path.endsWith('.html') || path.endsWith('.htm')) {
    return 'text/html';
  }
  if (path.endsWith('.svg')) {
    return 'image/svg+xml';
  }
  if (path.endsWith('.json')) {
    return 'application/json';
  }

  return 'text/plain';
}

function createDataUrl (source: string, mimeType: string): string {
  return `data:${mimeType};charset=utf-8,${encodeURIComponent(source)}`;
}
