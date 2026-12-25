import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DaemonDirectoryLock, DaemonDirectoryLockedError } from '../../src/storage/daemon-directory-lock.js';

describe('daemon data-directory lock', () => {
  let dataDirectory: string | undefined;
  let lock: DaemonDirectoryLock | undefined;

  afterEach(async () => {
    await lock?.release();
    if (dataDirectory) {
      await rm(dataDirectory, { recursive: true, force: true });
    }
  });

  it('excludes a second writer and releases ownership when closed', async () => {
    dataDirectory = await mkdtemp(path.join(tmpdir(), 'artis-daemon-lock-'));
    lock = await DaemonDirectoryLock.acquire(dataDirectory);

    await expect(DaemonDirectoryLock.acquire(dataDirectory)).rejects.toBeInstanceOf(DaemonDirectoryLockedError);
    await lock.release();
    lock = undefined;

    const nextLock = await DaemonDirectoryLock.acquire(dataDirectory);

    await nextLock.release();
  });
});
