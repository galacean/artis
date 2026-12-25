/**
 * Resolve host resource references synchronously to nonempty loadable URLs without modifying node data.
 * Host should return references from outside its namespace in their original form; the parser should isolate instances and preserve them during reconstruction.
 * @param reference Resource reference or external URL
 * @returns The current host that can load an address.
 */
export type ResourceResolver = (reference: string) => string;

/** Only extract the resource path's suffix, ignoring query parameters and fragment. */
export function resourceExtension (url: string): string {
  return url.split(/[?#]/, 1)[0].match(/\.([^./]+)$/)?.[1].toLowerCase() ?? '';
}

/** This is the entry point for accessing publicly available instance-level resource addresses, designed for custom loading and exporting. */
export type ArtisResources = {
  /**
   * Reuse resource resolution capabilities when loading or downloading to customize.
   * When the resolver is not configured, return the original data without modifying the canvas.
   * @param reference Resource reference or external URL
   * @returns The current host that can load an address.
   */
  resolve(reference: string): string;
}
