import { getMimeType, createDataUrl } from './mime-utils';
import { resolvePath, normalizePath, splitResourcePath, shouldRewriteResource } from './path-utils';

/**
 * Translate the document's relative resource paths into embeddable URLs while preserving the original query/hash suffix.
 * @param rawPath Unparsed resource references in the document
 * @param fromPath The document path of the referenced document.
 * @returns Internal file corresponding to the data URL; external or missing resources kept as is.
 */
export type DocumentFileUrlFactory = (rawPath: string, fromPath: string) => string

/**
 * Normalize file records to a map where the key is the source path.
 * @param files "record the original file"
 * @returns Normalize the Map
 */
export function normalizeDocumentFiles (files: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(files).map(([path, source]) => [normalizePath(path), source]));
}

/**
 * Create a factory function to convert file paths to data URLs, ensuring that the same file is reused consistently.
 * Fall back to original source on circular references during resolution to prevent endless recursive expansion.
 * @param files Normalize the file table.
 * @returns URL factory function
 */
export function createDocumentFileUrlFactory (files: Map<string, string>): DocumentFileUrlFactory {
  const urlCache = new Map<string, string>();
  const resolving = new Set<string>();

  /**
   * Parse a single document resource reference, performing recursive transformations and caching data URLs within the internal file boundary.
   * @param rawPath The original resource path in the document, including query or hash.
   * @param fromPath Get the path of the file where the current reference is located.
   * @returns Use an internal resource's data URL, or use the original path without modification.
   */
  const createFileUrl: DocumentFileUrlFactory = (rawPath: string, fromPath: string): string => {
    const { path, suffix } = splitResourcePath(rawPath);
    const resolvedPath = resolvePath(path, fromPath);

    if (!files.has(resolvedPath)) {
      return rawPath;
    }

    let url = urlCache.get(resolvedPath);

    if (url == null || url === '') {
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

/**
 * Return the transformed source code for files with matching extensions, returning the original source code without transformation for types that do not match.
 * @param path "Set the file path."
 * @param source Original source code
 * @param createFileUrl URL factory
 * @param resolving The set of paths being parsed, to prevent cycles.
 * @returns "Transformed source code"
 */
export function transformDocumentFile (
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

/**
 * Replace the resource references for HTML tags, inline styles, and inline scripts.
 * Keep the external protocol URL and anchor unchanged.
 * @param path The current file path
 * @param source The original HTML.
 * @param createFileUrl URL factory
 * @returns Transformed HTML
 */
export function transformHTMLDocument (
  path: string,
  source: string,
  createFileUrl: DocumentFileUrlFactory,
): string {
  // First isolate comments, raw-text elements, and complete tags so script strings and data-src are not mistaken for HTML attributes.
  return source.replace(
    /<!--[\s\S]*?-->|<(script|style|textarea|title)\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/\1\s*>|<[a-z][a-z0-9:-]*\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi,
    (match, rawTag: string | undefined) => {
      if (match.startsWith('<!--')) {
        return match;
      }
      const opening = (/^<(?:"[^"]*"|'[^']*'|[^'">])*>/.exec(match))?.[0];

      if (opening == null || opening === '') {
        return match;
      }
      const rewritten = transformHTMLAttributes(path, opening, createFileUrl);

      if (rawTag == null || rawTag === '') {
        return rewritten;
      }
      const closingIndex = match.lastIndexOf('</');
      const content = match.slice(opening.length, closingIndex);
      const tagName = rawTag.toLowerCase();
      const transformed = tagName === 'style'
        ? transformCSSDocument(path, content, createFileUrl)
        : tagName === 'script'
          ? transformJSDocument(path, content, createFileUrl)
          : content;

      return rewritten + transformed + match.slice(closingIndex);
    },
  );
}

/**
 * Rewrite the src/href attribute in the label while preserving the case of attributes, equal signs, and quotation styles.
 * @param path The current document path
 * @param tag Complete start tag
 * @param createFileUrl Internal resource URL factory
 */
function transformHTMLAttributes (path: string, tag: string, createFileUrl: DocumentFileUrlFactory): string {
  return tag.replace(
    /(\s+)([^\s"'<>/=]+)(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g,
    (match, space: string, name: string, equals: string, double: string | undefined, single: string | undefined, bare: string | undefined) => {
      if (!/^(src|href)$/i.test(name)) {
        return match;
      }
      const url = decodeHTMLAttribute(double ?? single ?? bare ?? '');

      if (!shouldRewriteResource(url)) {
        return match;
      }
      const resolved = createFileUrl(url, path);

      if (resolved === url) {
        return match;
      }
      const quote = single !== undefined ? '\'' : '"';
      const value = resolved.replaceAll('&', '&amp;').replaceAll(quote, quote === '"' ? '&quot;' : '&#39;');

      return `${space}${name}${equals}${quote}${value}${quote}`;
    },
  );
}

/**
 * Decode common naming and numeric entities in attribute values to provide resource factories with actual URLs.
 * @param value Original HTML attribute text
 * @returns Decoded attribute values
 */
function decodeHTMLAttribute (value: string): string {
  return value.replace(/&(?:amp|quot|apos|lt|gt|#39|#x27|#34|#x22);/gi, entity => {
    const normalized = entity.toLowerCase();

    if (normalized === '&amp;') {
      return '&';
    }
    if (normalized === '&quot;' || normalized === '&#34;' || normalized === '&#x22;') {
      return '"';
    }
    if (normalized === '&apos;' || normalized === '&#39;' || normalized === '&#x27;') {
      return '\'';
    }
    if (normalized === '&lt;') {
      return '<';
    }
    if (normalized === '&gt;') {
      return '>';
    }

    return entity;
  });
}

/**
 * Rewrite resource references in CSS url() and @import to data URLs.
 * @param path The current file path
 * @param source Original CSS
 * @param createFileUrl URL factory
 * @returns Transformed CSS
 */
export function transformCSSDocument (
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

/**
 * Rewrite static import, dynamic import, and from module references in JS to data URLs.
 * @param path The current file path
 * @param source Original JS
 * @param createFileUrl URL factory
 * @returns Transformed JS
 */
export function transformJSDocument (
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
