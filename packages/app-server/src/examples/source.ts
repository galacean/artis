import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isLoopbackHostname } from '@galacean/artis-app-protocol';
import catalog from './catalog.json' with { type: 'json' };
import { contentHash } from '../workspaces/object-store.js';
import { isExampleURL, maxCatalogBytes, parseCatalog, readExampleArchive, validateCatalog } from './format.js';
import type { ExampleEntry } from './format.js';

/** Only a configured distribution may supply examples. Never extract archive paths to disk. */
export function unpack(bytes: Uint8Array) {
  const files = readExampleArchive(bytes);

  return (name: string): Buffer => {
    if (!Object.hasOwn(files, name)) { throw new Error('Missing example file: ' + name); }

    return Buffer.from(files[name]);
  };
}

export class ExampleSource {
  private readonly catalogURL?: URL;
  private readonly cache: string;
  private readonly controller = new AbortController();
  private current?: Promise<ExampleEntry[]>;
  private readonly downloads = new Map<string, Promise<Buffer>>();

  constructor(directory: string, catalogUrl?: string) {
    if (catalogUrl !== undefined) {
      const url = new URL(catalogUrl);

      if (!isExampleURL(catalogUrl, url.protocol === 'http:' && isLoopbackHostname(url.hostname) ? url.origin : undefined)) {
        throw new Error('Example catalog must use HTTPS or loopback HTTP without credentials, query or fragment.');
      }
      this.catalogURL = url;
    }
    this.cache = join(directory, 'example-cache', this.catalogURL ? contentHash(this.catalogURL.href) : 'builtin');
  }

  close(): void { this.controller.abort(); }

  catalog(): Promise<ExampleEntry[]> {
    if (!this.catalogURL) {
      this.current ??= Promise.resolve(validateCatalog(catalog));

      return this.current;
    }
    this.current ??= this.loadCatalog(this.catalogURL).finally(() => { this.current = undefined; });

    return this.current;
  }

  async archive(entry: ExampleEntry) {
    const key = entry.sha256;
    const pending = this.downloads.get(key) ?? this.loadArchive(entry).finally(() => { this.downloads.delete(key); });

    this.downloads.set(key, pending);

    return unpack(await pending);
  }

  private async fetch(url: string, limit: number, timeout: number) {
    const signal = AbortSignal.any([this.controller.signal, AbortSignal.timeout(timeout)]);
    const response = await fetch(url, { signal, redirect: 'error' });

    if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
      await response.body?.cancel();
      throw new Error('Example download failed: ' + response.status);
    }
    const chunks: Uint8Array[] = [];
    let total = 0;

    const reader = response.body.getReader();

    try {
      for (;;) {
        const { value, done } = await reader.read();

        if (done) { break; }
        total += value.byteLength;
        if (total > limit) {
          await reader.cancel();
          throw new Error('Example download too large.');
        }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }

    return Buffer.concat(chunks);
  }

  private async save(file: string, bytes: Buffer) {
    const temp = file + '.' + randomUUID();

    await mkdir(this.cache, { recursive: true });
    try {
      await writeFile(temp, bytes);
      await rename(temp, file);
    } finally { await rm(temp, { force: true }); }
  }

  private async loadCatalog(url: URL) {
    const file = join(this.cache, 'catalog.json');
    let bytes: Buffer;

    try {
      bytes = await this.fetch(url.href, maxCatalogBytes, 5000);
    } catch (error) {
      this.controller.signal.throwIfAborted();
      const cached = await readFile(file).catch(() => undefined);

      if (!cached) { throw error; }

      return parseCatalog(cached, url.origin);
    }
    const catalog = parseCatalog(bytes, url.origin);

    await this.save(file, bytes);

    return catalog;
  }

  private async loadArchive(entry: ExampleEntry) {
    const file = join(this.cache, entry.sha256 + '.zip');
    const valid = (bytes: Buffer) => bytes.length === entry.size && contentHash(bytes) === entry.sha256;
    const cached = await readFile(file).catch(() => undefined);

    if (cached && valid(cached)) { return cached; }
    const bytes = await this.fetch(entry.archive, entry.size, 30000);

    if (!valid(bytes)) { throw new Error('Example integrity check failed: ' + entry.id); }
    await this.save(file, bytes);

    return bytes;
  }
}
