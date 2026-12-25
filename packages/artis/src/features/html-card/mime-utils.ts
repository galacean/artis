/**
 * Determine MIME type by extending the file extension; fall back to `text/plain` if no match is found.
 * @param path Resource paths are mapped to MIME types by extension.
 * @returns The corresponding MIME type string.
 */
export function getMimeType (path: string): string {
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

/**
 * Encode the source text content into a data URL of the specified MIME type.
 * @param source Source text to encode.
 * @param mimeType Content's MIME type.
 * @returns Like a data URL of the form `data:{mimeType};charset=utf-8,{encoded}`.
 */
export function createDataUrl (source: string, mimeType: string): string {
  return `data:${mimeType};charset=utf-8,${encodeURIComponent(source)}`;
}
