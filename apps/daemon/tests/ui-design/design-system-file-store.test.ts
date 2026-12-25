import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { UIFileConflictError } from '@galacean/artis-plugins/ui-design/server/file-system';
import { UIDesignSystemFileStore } from '@galacean/artis-plugins/ui-design/server/design-system-file-store';
import { uiStorage } from '../ui-storage-fixture.js';

describe('UI design-system file store', () => {
  let dataDirectory: string | undefined;

  afterEach(async () => {
    if (dataDirectory) {
      await rm(dataDirectory, { recursive: true, force: true });
      dataDirectory = undefined;
    }
  });

  it('publishes CAS revisions and immutable task snapshots with verified files', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-ui-design-system-'));
    const store = new UIDesignSystemFileStore(await uiStorage(dataDirectory));
    const files = [{ path: 'DESIGN.md', content: '# Design system\n\nUse calm neutral surfaces.\n' }];
    const first = await store.publishProjectDesignSystem('project-1', 'custom-one', 0, 'imported', files);

    expect(first.reference).toMatchObject({ id: 'project:custom-one', revision: 1 });
    expect((await store.readProjectDesignSystem('project-1', 'custom-one', 1))?.files.get('DESIGN.md')?.toString()).toBe(files[0].content);
    await expect(store.publishProjectDesignSystem('project-1', 'custom-one', 0, 'imported', files)).resolves.toMatchObject({
      reference: first.reference,
    });
    await expect(store.publishProjectDesignSystem('project-1', 'custom-one', 0, 'edited', files)).rejects.toBeInstanceOf(UIFileConflictError);

    const second = await store.publishProjectDesignSystem('project-1', 'custom-one', 1, 'edited', [
      { path: 'DESIGN.md', content: '# Design system\n\nUse warm neutral surfaces.\n' },
    ]);

    expect(second.reference.revision).toBe(2);
    expect(second.reference.contentHash).not.toBe(first.reference.contentHash);
    const snapshot = await store.publishSnapshot('project-1', 'snapshot-one', first.reference, files);

    expect(snapshot.designSystem).toEqual(first.reference);
    expect(await store.publishSnapshot('project-1', 'snapshot-one', first.reference, files)).toEqual(snapshot);
    await expect(store.publishSnapshot('project-1', 'snapshot-one', second.reference, files)).rejects.toBeInstanceOf(UIFileConflictError);
    const storage = await uiStorage(dataDirectory);

    storage.database.close();
    await storage.database.initialize();
    expect(store.listIndexedProjectSystems('project-1')).toMatchObject([{ revision: 1 }, { revision: 2 }]);
    expect(await store.readSnapshot('project-1', 'snapshot-one')).toEqual(snapshot);
    expect(store.listIndexedProjectSystems('project-1')).toHaveLength(2);
    expect(store.listIndexedSnapshots('project-1')).toHaveLength(1);
  });
});
