import { isDocumentPath } from '@galacean/artis-app-protocol';
import type { DocumentDescriptor } from '@galacean/artis-app-protocol';
import type { AppClient } from '../client.js';
import type { DocumentResources } from './types.js';

/** Create a resource access interface using the host-provided address resolution function, reading within the document list. */
export function createDocumentResources(document: DocumentDescriptor, url: (file: string) => string, fetcher: typeof fetch = fetch): DocumentResources {
  const declared = new Set(document.files.map(file => file.path));
  const resolve = (file: string): string => {
    if (!isDocumentPath(file) || !declared.has(file)) {
      throw new Error('File is not declared by this document.');
    }

    return url(file);
  };
  const readBytes = async (file: string, signal?: AbortSignal): Promise<Uint8Array> => {
    const response = await fetcher(resolve(file), { signal });

    if (!response.ok) {
      throw new Error(`Cannot read document file (${response.status}).`);
    }

    return new Uint8Array(await response.arrayBuffer());
  };

  return { url: resolve, readBytes, readText: async (file, signal) => new TextDecoder('utf-8', { fatal: true }).decode(await readBytes(file, signal)) };
}

/** Access document resources through the project client, and parse the current service connection when reading. */
export function createProjectDocumentResources(client: AppClient, projectId: string, document: DocumentDescriptor): DocumentResources {
  const files = new Map(document.files.map(file => [file.path, file.sha256]));
  const resources = createDocumentResources(document, path => client.projectResourceURL(projectId, files.get(path)!),
    (input, init) => client.transport.fetch(String(input), init));

  resources.previewURL = async signal => (await client.createDocumentPreview(projectId, document.documentId, document.entry,
    document.files.map(file => ({ path: file.path, hash: file.sha256 })), signal)).entryURL;

  return resources;
}
