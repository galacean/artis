import path from 'node:path';
import { createResourceReference, parseResourceReference } from '@galacean/artis-app-protocol';
import { MediaOutputStore } from '@galacean/artis-app-server/media/media-output-store';
import type { MediaOutputOptions, MediaResourceRepository } from '@galacean/artis-app-server/media/media-output-store';
import { WorkspaceObjectStore } from '@galacean/artis-app-server/workspaces/object-store';

const repositories = new Map<string, MediaResourceRepository>();

/** Media unit tests share a repository boundary; project/SQLite integration is tested through the real server. */
export function createTestMediaOutput(root: string, options: MediaOutputOptions = {}): MediaOutputStore {
  let repository = repositories.get(root);

  if (!repository) {
    const objects = new WorkspaceObjectStore(path.join(root, 'objects'));
    const records = new Map<string, { hash: string; mimeType: string; size: number; owners: Set<string> }>();
    let sequence = 0;

    repository = {
      async save(projectId, bytes, mimeType, fileName, origin, owner) {
        const hash = await objects.put(bytes);
        const reference = createResourceReference(hash, fileName.split('.').at(-1));
        const key = `${projectId}:${hash}`;
        const record = records.get(key) ?? { hash, mimeType, size: bytes.length, owners: new Set<string>() };

        record.owners.add(owner ?? `${origin}:${sequence++}`);
        records.set(key, record);

        return { path: reference, fileName, mimeType, size: bytes.length };
      },
      async release(projectId, reference, owner) {
        const key = `${projectId}:${parseResourceReference(reference)?.hash}`;
        const record = records.get(key);

        record?.owners.delete(owner);
        if (record?.owners.size === 0) { records.delete(key); }
      },
      async open(projectId, reference) {
        const hash = parseResourceReference(reference)?.hash;
        const record = records.get(`${projectId}:${hash}`);

        if (!record || !await objects.contains(record.hash, record.size)) { throw new Error('Project resource not found.'); }

        return { path: objects.file(record.hash), mimeType: record.mimeType, size: record.size };
      },
      async read(projectId, reference) {
        const selected = await this.open(projectId, reference);

        return { bytes: await objects.read(parseResourceReference(reference)!.hash), mimeType: selected.mimeType };
      },
    };
    repositories.set(root, repository);
  }

  return new MediaOutputStore(repository, options);
}
