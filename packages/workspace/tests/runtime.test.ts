import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile, symlink, readdir, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scaffoldWorkspace, startWorkspaceRuntime, parseDeclaration } from '../src/node/index.js';
import { WorkspaceClient } from '../src/client.js';
import { hash } from '../src/node/files.js';
import type { WorkspaceRuntime } from '../src/node/runtime.js';
const roots: string[] = [];
const runtimes: WorkspaceRuntime[] = [];

afterEach(async () => { await Promise.all(runtimes.splice(0).map(runtime => runtime.close())); await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });
async function fixture() {
 const root = await mkdtemp(path.join(tmpdir(), 'artis-works-'));

 roots.push(root); await scaffoldWorkspace(root);

 return root;
}
async function start(root: string) {
 const runtime = await startWorkspaceRuntime({ root, workspaceId: 'test' });

 runtimes.push(runtime);

 return runtime;
}
const source = (id: string, file = `output/${id}.txt`) => `export default <Document id="${id}" src="${file}" />;`;
const work = (runtime: WorkspaceRuntime, id: string) => runtime.state().works.find(work => work.workId === id)!;

describe('static per-work runtime', () => {
  it('removes an incomplete upload when the sender cancels after the first chunk', async () => {
    const root = await fixture();
    const runtime = await start(root);
    const client = new WorkspaceClient({ baseUrl: runtime.url, token: runtime.token });
    const abort = new AbortController();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(65536)); },
    });
    const staged = () => readdir(path.join(root, '.artis/uploads')).catch(() => []);
    const name = 'references/interrupted.bin';
    const uploading = client.putFile(name, null, stream, undefined, abort.signal);

    try { await expect.poll(staged).toHaveLength(1); } finally {
      abort.abort();
      await expect(uploading).rejects.toMatchObject({ name: 'AbortError' });
    }
    await expect.poll(staged).toHaveLength(0);
    expect((await client.fingerprint(name)).hash).toBeNull();
  });

  it('checks streamed input before publishing and discards partial staging files', async () => {
    const root = await fixture();
    const runtime = await start(root);
    const client = new WorkspaceClient({ baseUrl: runtime.url, token: runtime.token });
    const data = Buffer.alloc(1024 * 1024, 12);
    const stream = () => new Blob([data]).stream();
    const name = 'references/large.bin';

    await expect(client.putFile(name, null, stream(), '0'.repeat(64))).rejects.toMatchObject({ code: 'INPUT_MISMATCH' });
    expect((await client.fingerprint(name)).hash).toBeNull();
    await client.putFile(name, null, stream(), hash(data));
    expect((await client.fingerprint(name)).hash).toBe(hash(data));
    expect(await readdir(path.join(root, '.artis/uploads'))).toEqual([]);
  });

  it('tracks additions and removals inside a document root while ignoring unrelated work files', async () => {
    const root = await fixture();

    await mkdir(path.join(root, 'output/site'), { recursive: true });
    await mkdir(path.join(root, 'output/unrelated'), { recursive: true });
    await writeFile(path.join(root, 'output/site/index.html'), '<h1>Page</h1>');
    await writeFile(path.join(root, 'works/page.tsx'), 'export default <Document id="page" src="output/site/index.html" root="output/site"/>;');
    const runtime = await start(root);
    const initial = work(runtime, 'page').generation!.id;

    await writeFile(path.join(root, 'output/unrelated/file.txt'), 'other work');
    await runtime.check();
    expect(work(runtime, 'page').generation!.id).toBe(initial);
    await writeFile(path.join(root, 'output/site/notes.txt'), 'included file');
    await runtime.check();
    const added = work(runtime, 'page').generation!;

    expect(added.id).not.toBe(initial);
    expect(added.resources.some(file => file.path === 'output/site/notes.txt')).toBe(true);
    expect(added.resources.some(file => file.path.startsWith('output/unrelated/'))).toBe(false);
    await rm(path.join(root, 'output/site/notes.txt'));
    await runtime.check();
    expect(work(runtime, 'page').generation!.id).toBe(initial);
  });

  it('reuses accepted content after a baseline update and runtime restart', async () => {
    const root = await fixture();

    await writeFile(path.join(root, 'works/a.tsx'), 'export default <Text id="a" text="same"/>;');
    const runtime = await start(root);
    const client = new WorkspaceClient({ baseUrl: runtime.url, token: runtime.token });
    const first = work(runtime, 'a').generation!;

    await client.updateContext({ works: [{ workId: 'a', hash: first.id, deleted: false }] });
    await runtime.check();
    expect(work(runtime, 'a').generation?.id).toBe(first.id);
    await runtime.close();
    const restarted = await start(root);

    expect(work(restarted, 'a').generation?.id).toBe(first.id);
    expect((await readdir(path.join(root, '.artis/generations'))).filter(name => name.startsWith('g-'))).toHaveLength(1);
    await writeFile(path.join(root, 'works/a.tsx'), 'export default <Text id="a" text="changed"/>;');
    await restarted.check();
    expect(work(restarted, 'a').generation?.baseHash).toBe(first.id);
    expect(work(restarted, 'a').generation?.id).not.toBe(first.id);
  });
  it('automatically collects expired candidates after their transfer lease is released', async () => {
    const root = await fixture();

    await writeFile(path.join(root, 'works/a.tsx'), source('a'));
    await writeFile(path.join(root, 'output/a.txt'), 'first');
    const runtime = await startWorkspaceRuntime({ root, workspaceId: 'test', retention: { keepRecentPerWork: 1, gracePeriodMs: 0, maintenanceIntervalMs: 100 } });

    runtimes.push(runtime);
    const client = new WorkspaceClient({ baseUrl: runtime.url, token: runtime.token });
    const first = work(runtime, 'a').generation!;
    const release = await client.retainGeneration(first.id);

    try {
      await writeFile(path.join(root, 'output/a.txt'), 'second');
      await runtime.check();
      await expect.poll(() => runtime.state().storage?.generations).toBe(2);
      expect(new TextDecoder().decode(await client.readFile(first, 'output/a.txt'))).toBe('first');
    } finally { await release(); }
    await expect.poll(() => runtime.state().storage?.generations).toBe(1);
    await expect(lstat(path.join(root, '.artis/generations', first.id))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('never evaluates declarations, rejects indirect expressions, imports, layout and identity changes', async () => {
    const root = await fixture();

    for (const text of ['globalThis.__sideEffect=1;export default <Text id="a" text="x"/>;', 'export default <Text id="a" text={(()=>{throw Error("executed")})()}/>;', 'import "./evil.js";export default <Text id="a" text="x"/>;', 'export default <Text id="a" {...{text:"x"}}/>;', 'export default <Text id="a" text="x" width={100}/>;', 'export default <Text id="other" text="x"/>;']) {
      expect(() => parseDeclaration(text, 'a')).toThrow();
    }
    await writeFile(path.join(root, 'artis.config.ts'), 'throw Error("must never execute")');
    await writeFile(path.join(root, 'works/a.tsx'), 'export default <Text id="a" text="hello" />;');
    const runtime = await start(root);

    expect(work(runtime, 'a').status).toBe('ready');
    expect(work(runtime, 'a').generation?.items[0].property.text).toBe('hello');
  });
  it('isolates invalid works and watches referenced files without changing unchanged candidates', async () => {
    const root = await fixture();

    await writeFile(path.join(root, 'works/a.tsx'), source('a'));
    await writeFile(path.join(root, 'output/a.txt'), 'first');
    await writeFile(path.join(root, 'works/b.tsx'), source('b'));
    const runtime = await start(root);

    expect(work(runtime, 'b').status).toBe('invalid');
    const first = work(runtime, 'a').generation!;

    await writeFile(path.join(root, 'output/unrelated.txt'), 'scratch');
    await runtime.check();
    expect(work(runtime, 'a').generation?.id).toBe(first.id);
    await writeFile(path.join(root, 'output/a.txt'), 'second');
    await expect.poll(() => work(runtime, 'a').generation?.id, { timeout: 10000 }).not.toBe(first.id);
    const client = new WorkspaceClient({ baseUrl: runtime.url, token: runtime.token, resourceToken: runtime.resourceToken });

    expect(await (await fetch(client.fileUrl(first, 'output/a.txt'))).text()).toBe('first');
    expect((await fetch(client.fileUrl(first, 'works/a.tsx'))).status).toBe(403);
    const response = await fetch(client.fileUrl(first, 'output/a.txt'), { headers: { Range: 'bytes=0-1' } });

    expect(response.status).toBe(206); expect(await response.text()).toBe('fi');
    await writeFile(path.join(root, 'output/b.txt'), 'repaired');
    await expect.poll(() => work(runtime, 'b').status, { timeout: 10000 }).toBe('ready');
    await writeFile(path.join(root, 'works/a.tsx'), 'export default <Text id="a" text={fetch("bad")}/>;');
    await runtime.check();
    expect(work(runtime, 'a').status).toBe('invalid');
    expect(work(runtime, 'a').generation?.items[0].type).toBe('card');
    await expect(client.verify(first.id)).rejects.toMatchObject({ code: 'CANDIDATE_CHANGED' });
  });
  it('keeps old content and validates the current document directory contract', async () => {
    const root = await fixture();

 await mkdir(path.join(root, 'output/site'));
    await writeFile(path.join(root, 'works/page.tsx'), 'export default <Document id="page" src="output/site/index.html" root="output/site"/>;');
    await writeFile(path.join(root, 'output/site/index.html'), '<img src="missing.png">');
    const runtime = await start(root);

 expect(work(runtime, 'page').status).toBe('invalid');
    await writeFile(path.join(root, 'output/site/index.html'), '<h1>site</h1>');
    await runtime.check(); expect(work(runtime, 'page').status).toBe('ready');
    await writeFile(path.join(root, 'output/site/debug.txt'), 'still included until batch 2');
    await runtime.check(); expect(work(runtime, 'page').generation?.resources.some(file => file.path.endsWith('debug.txt'))).toBe(true);
  });
  it('uses explicit or derived video posters without another node', async () => {
    const root = await fixture();

    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=64x64:d=0.2', '-pix_fmt', 'yuv420p', '-y', path.join(root, 'output/clip.mp4')]);
    await writeFile(path.join(root, 'works/clip.tsx'), 'export default <Video id="clip" src="output/clip.mp4"/>;');
    const runtime = await start(root); const generation = work(runtime, 'clip').generation!;

    expect(work(runtime, 'clip').status).toBe('ready'); expect(generation.items).toHaveLength(1); expect(generation.items[0].property.poster).toMatch(/^artis-resource:/);
    const client = new WorkspaceClient({ baseUrl: runtime.url, token: runtime.token });
    const poster = generation.resources.find(file => file.mediaType === 'image/png')!;

    await writeFile(path.join(root, 'output/cover.png'), await client.readFile(generation, poster.path));
    await writeFile(path.join(root, 'works/clip.tsx'), 'export default <Video id="clip" src="output/clip.mp4" poster="output/cover.png"/>;');
    await runtime.check(); expect(work(runtime, 'clip').generation?.resources.some(file => file.path === 'output/cover.png')).toBe(true);
  });
  it('rejects stale conditional writes, traversal and referenced symlinks', async () => {
    const root = await fixture(); const runtime = await start(root); const client = new WorkspaceClient({ baseUrl: runtime.url, token: runtime.token });

    await writeFile(path.join(root, 'output/a.txt'), 'draft');
    await expect(client.applyFiles([{ path: 'output/a.txt', expectedHash: hash('old'), content: 'lost' }])).rejects.toMatchObject({ code: 'FILE_CONFLICT' });
    await expect(client.applyFiles([{ path: '../escape', expectedHash: null, content: 'x' }])).rejects.toMatchObject({ code: 'PATH_INVALID' });
    await symlink('/etc/hosts', path.join(root, 'output/outside.txt'));
    await writeFile(path.join(root, 'works/outside.tsx'), source('outside'));
    await runtime.check(); expect(work(runtime, 'outside').diagnostics[0].code).toBe('SYMLINK_REJECTED');
  });
  it('does not interpret scan failures or a temporary missing declaration as deletion', async () => {
    const root = await fixture();

 await writeFile(path.join(root, 'works/a.tsx'), 'export default <Text id="a" text="one"/>;');
    const runtime = await start(root); const previous = work(runtime, 'a').generation!;
    const client = new WorkspaceClient({ baseUrl: runtime.url, token: runtime.token });

    await client.updateContext({ works: [{ workId: 'a', hash: previous.id, deleted: false }] });
    await rm(path.join(root, 'works/a.tsx')); await runtime.check();
    expect(work(runtime, 'a').status).toBe('missing');
    await writeFile(path.join(root, 'works/a.tsx'), 'export default <Text id="a" text="back"/>;');
    await runtime.check(); expect(work(runtime, 'a').generation?.operation).toBe('upsert');
    await rm(path.join(root, 'works'), { recursive: true }); await runtime.check();
    expect(runtime.state().diagnostics).not.toEqual([]);
    expect(work(runtime, 'a').generation?.operation).toBe('upsert');
  });
});
