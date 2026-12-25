import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createReadStream } from 'node:fs';
import { chmod, lstat, mkdir, open, readFile, rename, rm } from 'node:fs/promises';
export function contentHash(bytes: string | Uint8Array): string { return createHash('sha256').update(bytes).digest('hex'); }
/** Save the immutable file content. Access to project resources requires host verification of authorization. */
export class WorkspaceObjectStore {
  constructor(private readonly root: string) { }
  /** Stream the uploaded content to immutable storage without temporarily holding the entire file in memory. */
  async ingest(input: AsyncIterable<Uint8Array>, limit: number): Promise<{ hash: string; size: number; head: Buffer }> {
    const directory = path.join(this.root, '.uploads');

    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = path.join(directory, randomUUID());
    const output = await open(temporary, 'wx', 0o600);
    const digest = createHash('sha256');
    let size = 0;
    let head = Buffer.alloc(0);

    try {
      for await (const chunk of input) {
        size += chunk.length;
        if (size > limit) { throw new RangeError('File exceeds upload limit.'); }
        if (head.length < 4096) { head = Buffer.concat([head, Buffer.from(chunk).subarray(0, 4096 - head.length)]); }
        digest.update(chunk);
        await output.writeFile(chunk);
      }
      const hash = digest.digest('hex');
      const file = this.file(hash);

      await output.sync();
      await output.close();
      await chmod(temporary, 0o400);
      await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
      await rename(temporary, file);

      return { hash, size, head };
    } finally {
      await output.close().catch(() => undefined);
      await rm(temporary, { force: true });
    }
  }
  file(hash: string): string {
    if (!/^[a-f0-9]{64}$/.test(hash)) {
      throw new Error('Invalid content identity.');
    }

    return path.join(this.root, hash.slice(0, 2), hash);
  }
  async put(bytes: Uint8Array): Promise<string> {
    return this.putStream(new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close(); } }), contentHash(bytes), bytes.length);
  }
  async putStream(stream: ReadableStream<Uint8Array>, expectedHash: string, expectedSize: number): Promise<string> {
    const file = this.file(expectedHash);

    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const temporary = `${file}.${randomUUID()}.tmp`;
    const output = await open(temporary, 'wx', 0o600);
    const reader = stream.getReader();
    const digest = createHash('sha256');
    let size = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          break;
        }
        size += value.length;
        if (size > expectedSize || size > 512 * 1024 * 1024) {
          throw new Error('Resource stream exceeds declared size.');
        }
        digest.update(value);
        await output.writeFile(value);
      }
      if (size !== expectedSize || digest.digest('hex') !== expectedHash) {
        throw new Error('Resource stream hash mismatch.');
      }
      await output.sync();
      await output.close();
      await chmod(temporary, 0o400);
      await rename(temporary, file);

      return expectedHash;
    } finally {
      await output.close().catch(() => undefined);
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
      await rm(temporary, { force: true });
    }
  }
  async contains(hash: string, size: number): Promise<boolean> {
    const file = this.file(hash);
    const info = await lstat(file).catch(() => undefined);

    if (!info?.isFile() || info.isSymbolicLink() || info.size !== size) {
      return false;
    }
    const digest = createHash('sha256');

    for await (const chunk of createReadStream(file)) {
      digest.update(chunk as Uint8Array);
    }

    return digest.digest('hex') === hash;
  }
  async stream(hash: string, signal: AbortSignal): Promise<ReadableStream<Uint8Array>> {
    const file = this.file(hash);

    if (!(await lstat(file)).isFile()) { throw new Error('Invalid content object.'); }
    signal.throwIfAborted();

    return Readable.toWeb(createReadStream(file, { signal })) as ReadableStream<Uint8Array>;
  }
  async read(hash: string): Promise<Buffer> {
    const file = this.file(hash);
    const info = await lstat(file);

    if (!info.isFile() || info.isSymbolicLink()) {
      throw new Error('Invalid content object.');
    }
    const bytes = await readFile(file);

    if (contentHash(bytes) !== hash) {
      throw new Error('Content object hash mismatch.');
    }

    return bytes;
  }
}
