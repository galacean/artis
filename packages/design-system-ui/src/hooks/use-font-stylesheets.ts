import { useEffect } from 'react';

type StylesheetEntry = {
  count: number;
  link: HTMLLinkElement;
}

const registries = new WeakMap<Document, Map<string, StylesheetEntry>>();

function registryFor (targetDocument: Document): Map<string, StylesheetEntry> {
  const current = registries.get(targetDocument);

  if (current) {
    return current;
  }
  const registry = new Map<string, StylesheetEntry>();

  registries.set(targetDocument, registry);

  return registry;
}

/** Share the font style sheet to the target document, returning the function that releases the reference after the last user has used it. Remove the corresponding link after the last user has used it. */
export function acquireFontStylesheets (
  urls: readonly string[],
  targetDocument: Document = document,
): () => void {
  const registry = registryFor(targetDocument);
  const acquired = Array.from(new Set(urls.filter(Boolean)));

  acquired.forEach(url => {
    const existing = registry.get(url);

    if (existing) {
      existing.count += 1;

      return;
    }
    const link = targetDocument.createElement('link');

    link.rel = 'stylesheet';
    link.href = url;
    link.dataset.hmFontStylesheet = 'true';
    targetDocument.head.appendChild(link);
    registry.set(url, { count: 1, link });
  });

  return () => {
    acquired.forEach(url => {
      const entry = registry.get(url);

      if (!entry) {
        return;
      }
      entry.count -= 1;
      if (entry.count > 0) {
        return;
      }
      entry.link.remove();
      registry.delete(url);
    });
  };
}

/** Load a shared font style sheet from a list of URLs, releasing references when dependencies change or components are unloaded. */
export function useFontStylesheets (urls: readonly string[]): void {
  const key = Array.from(new Set(urls.filter(Boolean))).sort().join('\n');

  useEffect(() => {
    if (!key || typeof document === 'undefined') {
      return undefined;
    }

    return acquireFontStylesheets(key.split('\n'));
  }, [key]);
}
