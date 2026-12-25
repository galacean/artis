import type { DocumentContext, DocumentView } from '@galacean/artis-app-client/renderer';
const textFile = /\.(?:html?|css|js|mjs|json|svg|txt)$/i;
const escape = (value: string): string => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);

export async function htmlDocumentView(context: DocumentContext): Promise<Extract<DocumentView, {
  kind: 'html' | 'html-url';
}>> {
  if (context.resources.previewURL) {
    return { kind: 'html-url', url: await context.resources.previewURL(context.signal), sandbox: 'allow-scripts allow-popups allow-downloads' };
  }

  return htmlFileView(context);
}

/** In-memory drafts and standalone SDK hosts can still render a virtual file package. */
export async function htmlFileView(context: DocumentContext): Promise<Extract<DocumentView, { kind: 'html' }>> {
  const { document, resources, signal } = context;
  const files: Record<string, string> = {};
  const binary = new Set(document.files.filter(file => !textFile.test(file.path)).map(file => file.path));
  const rewrite = (source: string, from: string): string => {
    const resolve = (reference: string): string => {
      if (/^(?:[a-z]+:|\/|#)/i.test(reference)) {
        return reference;
      }
      const path = decodeURIComponent(new URL(reference, `https://document.invalid/${from}`).pathname.slice(1));

      return binary.has(path) ? resources.url(path) : reference;
    };

    return source.replace(/\b(src|href|poster)\s*=\s*(["'])(.*?)\2/gi, (_match, name: string, quote: string, value: string) => `${name}=${quote}${resolve(value)}${quote}`)
      .replace(/url\(\s*(["']?)([^)'"\s]+)\1\s*\)/gi, (_match, quote: string, value: string) => `url(${quote}${resolve(value)}${quote})`);
  };

  await Promise.all(document.files.filter(file => file.path === document.entry || textFile.test(file.path)).map(async file => {
    files[file.path] = rewrite(await resources.readText(file.path, signal), file.path);
  }));
  const origin = new URL(resources.url(document.entry), globalThis.location?.href ?? 'https://document.invalid').origin;
  const policy = `default-src 'none'; script-src 'unsafe-inline' data: blob:; style-src 'unsafe-inline' data: blob:; img-src data: blob: ${origin}; font-src data: ${origin}; media-src data: blob: ${origin}; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
  const clean = files[document.entry].replace(/<(?:base|meta)\b[^>]*>/gi, tag => /^<base\b/i.test(tag) || /http-equiv/i.test(tag) ? '' : tag);
  const head = `<meta http-equiv="Content-Security-Policy" content="${escape(policy)}">`;

  files[document.entry] = /<head\b[^>]*>/i.test(clean) ? clean.replace(/<head\b[^>]*>/i, value => value + head) : `<head>${head}</head>${clean}`;

  return { kind: 'html', entry: document.entry, files, sandbox: 'allow-scripts allow-popups allow-downloads' };
}
