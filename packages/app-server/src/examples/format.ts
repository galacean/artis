import { unzipSync } from 'fflate';

/** Shared by catalog maintenance and runtime import. */
export const maxCatalogBytes = 1024 * 1024;
export const maxArchiveBytes = 64 * 1024 * 1024;
export const maxExpandedBytes = 128 * 1024 * 1024;
export const maxFiles = 512;
export const assetPattern = /^[a-z0-9][a-z0-9_.-]*$/i;
export const idPattern = /^[a-z0-9][a-z0-9-]{0,79}$/;

export type ExampleEntry = {
  id: string;
  initial: boolean;
  title: Record<string, string>;
  description: Record<string, string>;
  tags: string[];
  plugins: string[];
  cover: string;
  archive: string;
  sha256: string;
  size: number;
};

/** A local development catalog may reference resources on its own loopback origin. */
export function isExampleURL(value: string, localOrigin?: string): boolean {
  if (typeof value !== 'string') { return false; }
  const url = URL.parse(value);

  return url !== null && (url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === localOrigin)) &&
    !url.username && !url.password && !url.search && !url.hash;
}

export function parseCatalog(bytes: Uint8Array, localOrigin?: string): ExampleEntry[] {
  if (bytes.length > maxCatalogBytes) { throw new Error('Example catalog is too large.'); }

  return validateCatalog(JSON.parse(new TextDecoder().decode(bytes)), localOrigin);
}

export function validateCatalog(input: unknown, localOrigin?: string): ExampleEntry[] {
  const data = input as { schemaVersion: number; examples: ExampleEntry[] };

  if (data?.schemaVersion !== 1 || !Array.isArray(data.examples) || data.examples.length > 500) {
    throw new Error('Invalid example catalog.');
  }
  const ids = new Set<string>();
  const labels = (value: string[]) => Array.isArray(value) && value.every(label => typeof label === 'string' && idPattern.test(label));
  const copy = (value: Record<string, string>) => typeof value?.en === 'string' && value.en.trim().length > 0 &&
    Object.values(value).every(text => typeof text === 'string' && text.length <= 512);

  return data.examples.map(raw => {
    const { initial = false, tags = [], plugins = [] } = raw ?? {};
    const entry = { ...raw, initial, tags, plugins };

    if (typeof entry.id !== 'string' || !idPattern.test(entry.id) || ids.has(entry.id) ||
        typeof entry.initial !== 'boolean' || !labels(entry.tags) || !labels(entry.plugins) ||
        !copy(entry.title) || !copy(entry.description) ||
        typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256) ||
        !isExampleURL(entry.archive, localOrigin) || !isExampleURL(entry.cover, localOrigin) ||
        !Number.isSafeInteger(entry.size) || entry.size < 1 || entry.size > maxArchiveBytes) {
      throw new Error('Invalid example catalog entry.');
    }
    ids.add(entry.id);

    return entry;
  });
}

export function readExampleArchive(bytes: Uint8Array) {
  if (bytes.length > maxArchiveBytes) { throw new Error('Example archive too large.'); }
  const required = ['project.json', 'copy.json', 'cover.webp'];
  const allowed = (name: string) => required.includes(name) || (name.startsWith('assets/') && assetPattern.test(name.slice(7)));
  const names = new Set<string>();
  let total = 0;
  const files = unzipSync(bytes, { filter({ name, size, originalSize, compression }) {
    total += originalSize;
    if (names.has(name) || names.size >= maxFiles || total > maxExpandedBytes ||
        (compression !== 0 && compression !== 8) || (compression === 0 && size !== originalSize) ||
        !allowed(name)) {
      throw new Error('Invalid example package.');
    }
    names.add(name);

    return true;
  } });

  if (required.some(name => !names.has(name))) { throw new Error('Incomplete example package.'); }

  return files;
}
