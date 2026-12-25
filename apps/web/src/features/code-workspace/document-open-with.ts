import { isDocumentMediaType } from '@galacean/artis-app-client/renderer';
import type { DocumentRendererSelection } from '@galacean/artis-app-client/renderer';
import { workspaceMediaTypes } from '@galacean/artis-workspace';
import { createAppTransport } from '../../shared/api/service-connection';
import { workspaceDocumentRegistry } from './viewer-library';
import { PREFERENCES_KEY, parseBrowserPreferences } from '../../shared/preferences-schema';
import { readBrowserPreferences, writeBrowserPreferences } from '../../shared/preferences-store';

export const ATTACHMENT = ':attachment';
export { workspaceDocumentRegistry };

type Associations = Record<string, string>;
let associations: Associations = {};

const CARD_KEY = 'artis.viewer-cards.v1';
const cardListeners = new Set<() => void>();
let cardChoices = readCards();

function readCards(): Map<string, string> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(CARD_KEY) ?? '{}');

    if (data && typeof data === 'object' && !Array.isArray(data)) {
      return new Map(Object.entries(data).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
    }
  } catch { /* A browser with storage disabled can still switch the current view. */ }

  return new Map();
}

export function cardKey(projectId: string, itemId: string): string {
  return JSON.stringify([createAppTransport().namespace, projectId, itemId]);
}

export const cardChoice = (key: string) => cardChoices.get(key);

function applyCards(next: Map<string, string>): void {
  cardChoices = next;
  cardListeners.forEach(listener => listener());
}

export function subscribeCards(listener: () => void): () => void {
  cardListeners.add(listener);

  return () => { cardListeners.delete(listener); };
}

function saveCards(next: Map<string, string>): void {
  try { localStorage.setItem(CARD_KEY, JSON.stringify(Object.fromEntries(next))); } catch { /* Session only. */ }
  applyCards(next);
}

export function setCardChoice(key: string, value?: string): void {
  const next = new Map(cardChoices);

  if (value === undefined) { next.delete(key); } else { next.set(key, value); }
  saveCards(next);
}

export function viewerSelection(value?: string): DocumentRendererSelection {
  return value === ATTACHMENT ? { mode: 'attachment' } : { rendererId: value };
}

export function forgetRenderer(id: string): void {
  const next = Object.fromEntries(Object.entries(associations).filter(([, value]) => value !== id));

  writeBrowserPreferences({ documentOpenWith: next });
  applyAssociations(next);
  saveCards(new Map([...cardChoices].filter(([, value]) => value !== id)));
}

function applyAssociations(next: Associations): void {
  if (Object.keys(next).length === Object.keys(associations).length &&
      Object.keys(next).every(key => associations[key] === next[key])) { return; }
  associations = next;
  const defaults = new Map<string, DocumentRendererSelection>();

  for (const [key, value] of Object.entries(next)) {
    defaults.set(key, viewerSelection(value));
  }
  // A file reported as application/octet-stream uses its extension to select a viewer.
  for (const [extension, mime] of Object.entries(workspaceMediaTypes)) {
    const choice = defaults.get(mime);

    if (choice && !defaults.has('.' + extension)) { defaults.set('.' + extension, choice); }
  }
  workspaceDocumentRegistry.setDefaults(defaults);
}

export function setOpenWith(key?: string, choice?: string): void {
  const next: Associations = key === undefined ? {} : { ...associations };

  if (key !== undefined) {
    if (choice === undefined) { delete next[key]; } else { next[key] = choice; }
  }
  writeBrowserPreferences({ documentOpenWith: Object.keys(next).length ? next : undefined });
  applyAssociations(next);
}

applyAssociations(readBrowserPreferences().documentOpenWith ?? {});

export function syncOpenWith(): () => void {
  const sync = (event: StorageEvent): void => {
    if (event.storageArea && event.storageArea !== window.localStorage) { return; }
    if (event.key === null || event.key === CARD_KEY) { applyCards(readCards()); }
    if (event.key === null || event.key === PREFERENCES_KEY) {
      applyAssociations(parseBrowserPreferences(event.newValue).documentOpenWith ?? {});
    }
  };

  window.addEventListener('storage', sync);
  applyCards(readCards());
  applyAssociations(readBrowserPreferences().documentOpenWith ?? {});

  return () => window.removeEventListener('storage', sync);
}

export const subscribeOpenWith = (listener: () => void) => workspaceDocumentRegistry.subscribe(listener);
export const openWithRevision = () => workspaceDocumentRegistry.revision;
export const hasCustomOpenWith = () => Object.keys(associations).length > 0;

/** Show one row per format, including registered extensions without a known MIME. */
export function openWithFormats() {
  const formats = new Map<string, Set<string>>();
  const add = (key: string, extension?: string): void => {
    const extensions = formats.get(key) ?? new Set<string>();

    if (extension !== undefined) { extensions.add(extension); }
    formats.set(key, extensions);
  };

  for (const plugin of workspaceDocumentRegistry.capabilities()) {
    for (const mime of plugin.mediaTypes) {
      if (isDocumentMediaType(mime) && mime !== 'application/octet-stream') { add(mime); }
    }
    for (const extension of plugin.extensions ?? []) {
      const suffix = extension.toLowerCase();

      if (/^\.[a-z0-9_-]+$/.test(suffix)) {
        const name = suffix.slice(1);

        add(Object.hasOwn(workspaceMediaTypes, name) ? workspaceMediaTypes[name] : suffix, suffix);
      }
    }
  }
  for (const [extension, mime] of Object.entries(workspaceMediaTypes)) { add(mime, '.' + extension); }
  for (const key of Object.keys(associations)) {
    if (!formats.has(key)) { add(key, key.startsWith('.') ? key : undefined); }
  }

  return Array.from(formats, ([key, aliases]) => {
    const extensions = [...aliases];
    const mediaType = key.startsWith('.') ? 'application/octet-stream' : key;
    const candidates = workspaceDocumentRegistry.candidates({ mediaType, entry: 'file' + (extensions[0] ?? '') });

    return { key, mediaType, extensions, candidates, choice: associations[key] };
  });
}
