/**
 * Normalize the path, handle . and .. segments, fold redundant separators, and return the relative path without leading or trailing slashes.
 * @param path The standardized path string.
 * @returns The normalized path.
 */
export function normalizePath (path: string): string {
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

/**
 * Get the directory portion of the path, normalize it first, and then extract the part before the last delimiter. Return an empty string if no delimiter is present.
 * @param path The string containing the path to the directory to be extracted.
 * @returns The directory path returns an empty string when the root or only the file name is provided.
 */
export function dirname (path: string): string {
  const normalizedPath = normalizePath(path);
  const index = normalizedPath.lastIndexOf('/');

  return index >= 0 ? normalizedPath.slice(0, index) : '';
}

/**
 * Resolve a target against the base path: normalize absolute paths directly; otherwise join to the base path's directory and normalize.
 * @param path The target path to be parsed.
 * @param fromPath Parse the reference path to provide a relative reference directory for the analysis.
 * @returns The string of the absolute form of the resolved path.
 */
export function resolvePath (path: string, fromPath: string): string {
  if (path.startsWith('/')) {
    return normalizePath(path);
  }

  return normalizePath(`${dirname(fromPath)}/${path}`);
}

/**
 * Split the resource path into a pure path and a query/anchor suffix.
 * @param path Resources with possible query or hash suffixes.
 * @returns Objects containing a pure path `path` and a suffix `suffix`, with `suffix` being an empty string when not present.
 */
export function splitResourcePath (path: string): { path: string; suffix: string } {
  const match = /^([^?#]*)([?#].*)?$/.exec(path);

  return {
    path: match?.[1] ?? path,
    suffix: match?.[2] ?? '',
  };
}

/**
 * Determine whether a resource URL requires rewriting; skip rewriting for URLs that start with a protocol header, a forward slash `//`, or an anchor `#`.
 * @param url Uncertain resources URL.
 * @returns The code should be modified to return true.
 */
export function shouldRewriteResource (url: string): boolean {
  return !/^(?:[a-z][a-z\d+.-]*:|#|\/\/)/i.test(url);
}
