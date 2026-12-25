import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { afterEach, expect, it } from 'vitest';
import { mkdtemp, readFile, writeFile, rm, mkdir, symlink } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { buildWork } from '../src/node/build-work';
import { compileWork, parseDeclaration, scaffoldWorkspace, validateProjectFiles, webProject } from '../src/node';
import { WorkCompiler } from '../src/node/work-compiler';

const declaration = 'export default <Document id="demo" sourceRoot="output/demo" root="output/demo/dist" src="output/demo/dist/index.html" />;';
const build = `const fs = require('node:fs');
fs.mkdirSync('dist');
fs.writeFileSync('dist/index.html', '<h1>' + fs.readFileSync('title.txt', 'utf8') + '</h1>');`;
let root: string;
const file = (name: string) => path.join(root, 'output/demo', name);
const run = (script = build) => buildWork(root, 'demo', [process.execPath, '-e', script]);

async function setup() {
  root = await mkdtemp(path.join(tmpdir(), 'build-work-'));
  await scaffoldWorkspace(root);
  await mkdir(file('node_modules'), { recursive: true });
  await writeFile(file('node_modules/ignore'), 'ignored');
  await writeFile(file('title.txt'), 'First');
  await writeFile(file('package.json'), '{}');
  await writeFile(file('package-lock.json'), '{}');
  await writeFile(path.join(root, 'works/demo.tsx'), declaration);
}

afterEach(async () => { if (root) { await rm(root, { recursive: true, force: true }); } });

it('keeps inputs separate from the rendered files and rejects mismatched remote lists', async () => {
  await setup();
  for (const name of ['.env', 'debug.log', 'id_rsa', 'secret.pem', 'credentials.json', 'tsconfig.tsbuildinfo']) {
    await writeFile(file(name), 'local only');
  }
  await run();
  const { generation } = await compileWork(root, 'workspace', 'demo');
  const project = webProject('demo', generation.items[0].extension!.artisWorkspace)!;

  expect(generation.sources.map(source => source.path)).toEqual([
    'output/demo/artis-build.json', 'output/demo/dist/index.html', 'output/demo/package-lock.json',
    'output/demo/package.json', 'output/demo/title.txt', 'works/demo.tsx',
  ]);
  expect(generation.resources.map(resource => resource.path)).toEqual(['output/demo/dist/index.html']);
  validateProjectFiles(generation, project);
  const source = generation.sources.find(entry => entry.path.endsWith('title.txt'))!;

  expect(() => validateProjectFiles({ ...generation, resources: [...generation.resources, { ...source, mediaType: 'text/plain' }] }, project)).toThrow();
  expect(() => validateProjectFiles({ ...generation, sources: [...generation.sources, { ...source, path: 'output/other/secret.txt' }] }, project)).toThrow();
  expect(() => validateProjectFiles({ ...generation, sources: generation.sources.filter(entry => entry !== source) }, project)).toThrow();
});

it('invalidates the last receipt when files change and keeps the previous page on failure', async () => {
  await setup();
  const compiler = new WorkCompiler(root, 'workspace');
  const check = async () => {
    await compiler.scan();

    return compiler.works[0];
  };

  expect((await check()).diagnostics[0].code).toBe('REBUILD_REQUIRED');
  await run();
  expect((await check()).status).toBe('ready');
  await writeFile(file('added.ts'), 'export {}');
  expect((await check()).diagnostics[0].code).toBe('REBUILD_REQUIRED');
  await writeFile(file('title.txt'), 'Second');
  await expect(run('process.exit(2)')).rejects.toMatchObject({ code: 'BUILD_FAILED' });
  await expect(run('')).rejects.toMatchObject({ code: 'BUILD_ENTRY' });
  await expect(run(build + `fs.writeFileSync('dist/index.html','<img src="/unavailable.png">');`)).rejects.toMatchObject({ code: 'DOCUMENT_DEPENDENCY' });
  expect(await readFile(file('dist/index.html'), 'utf8')).toBe('<h1>First</h1>');
  await run();
  expect((await check()).status).toBe('ready');
  expect(await readFile(file('dist/index.html'), 'utf8')).toBe('<h1>Second</h1>');
  await writeFile(file('dist/index.html'), 'manual edit');
  expect((await check()).status).toBe('invalid');
});

it('refuses a concurrent change or symlink and keeps the saved output', async () => {
  await setup();
  await run();
  await expect(run(build + `fs.writeFileSync(${JSON.stringify(file('title.txt'))},'concurrent');`)).rejects.toMatchObject({ code: 'INPUT_CHANGED' });
  await symlink(file('title.txt'), file('title-link'));
  await expect(run()).rejects.toMatchObject({ code: 'SYMLINK_REJECTED' });
  expect(await readFile(file('dist/index.html'), 'utf8')).toBe('<h1>First</h1>');
});

it('requires an owned project directory and an HTML entry inside a separate output directory', () => {
  for (const invalid of [
    declaration.replace('sourceRoot="output/demo"', 'sourceRoot="output/other"'),
    declaration.replace('root="output/demo/dist"', 'root="output/demo"'),
    declaration.replace('dist/index.html', 'src/main.tsx'), declaration.replaceAll('/dist', '/.env'),
    declaration.replaceAll('output/demo', 'references/demo'), declaration.replace('root="output/demo/dist"', ''),
  ]) {
    expect(() => parseDeclaration(invalid, 'demo')).toThrow();
  }
});

it('protects other works both before running the command and when publishing', async () => {
  await setup();
  const other = path.join(root, 'works/guide.tsx');
  const draft = file('dist/guide.html');
  const guide = 'export default <Document id="guide" src="output/demo/dist/guide.html" />;';
  const marker = path.join(root, 'started');

  await mkdir(file('dist'));
  await writeFile(draft, 'unsaved text');
  await writeFile(other, guide);
  await expect(run(build + `fs.writeFileSync(${JSON.stringify(marker)}, 'started');`)).rejects.toMatchObject({ code: 'FILE_OWNERSHIP_CONFLICT' });
  await expect(readFile(marker)).rejects.toMatchObject({ code: 'ENOENT' });
  await writeFile(other, guide.replace('demo/', 'demo-2/'));
  await expect(run(build + `fs.writeFileSync(${JSON.stringify(other)}, ${JSON.stringify(guide)});`)).rejects.toMatchObject({ code: 'FILE_OWNERSHIP_CONFLICT' });
  expect(await readFile(draft, 'utf8')).toBe('unsaved text');
  await expect(readFile(file('artis-build.json'))).rejects.toMatchObject({ code: 'ENOENT' });
});

it('protects saved claims while declarations are being edited and isolates unrelated invalid drafts', async () => {
  await setup();
  const context = path.join(root, '.artis/context/works.json');

  await writeFile(path.join(root, 'works/guide.tsx'), 'export default <Document');
  await writeFile(context, JSON.stringify([{ workId: 'guide', deleted: false, outputClaims: ['output/demo/dist/guide.html'] }]));
  await expect(run()).rejects.toMatchObject({ code: 'FILE_OWNERSHIP_CONFLICT' });
  await writeFile(context, JSON.stringify([{ workId: 'guide', deleted: false, outputClaims: ['output/guide.html'] }]));
  await run();
  expect(await readFile(file('dist/index.html'), 'utf8')).toBe('<h1>First</h1>');
});

it('includes poster and document root claims, without blocking similarly named projects', async () => {
  await setup();
  const other = path.join(root, 'works/video.tsx');

  await writeFile(other, 'export default <Video id="video" src="output/video.mp4" poster="output/demo/images/cover.png"/>;');
  await expect(run()).rejects.toMatchObject({ code: 'FILE_OWNERSHIP_CONFLICT' });
  await writeFile(other, 'export default <Document id="video" src="output/demo/text/page.html" root="output/demo/text"/>;');
  await expect(run()).rejects.toMatchObject({ code: 'FILE_OWNERSHIP_CONFLICT' });
  await writeFile(other, 'export default <Document id="video" src="output/demo-2/page.html" root="output/demo-2"/>;');
  await run();
  expect(await readFile(file('dist/index.html'), 'utf8')).toBe('<h1>First</h1>');
});

it('keeps live publishers exclusive and recovers when a publisher dies without cleanup', async () => {
  await setup();
  await run();
  const lock = path.join(root, '.artis/builds/demo.sqlite');
  const holder = spawn(process.execPath, ['-e', `
    const db = new (require('node:sqlite').DatabaseSync)(process.argv[1]);
    db.exec('BEGIN EXCLUSIVE');
    process.stdout.write('locked');
    setInterval(() => {}, 1000);
  `, lock], { stdio: ['ignore', 'pipe', 'ignore'] });

  try {
    await once(holder.stdout, 'data');
    await writeFile(file('title.txt'), 'Second');
    await expect(run()).rejects.toMatchObject({ code: 'BUILD_BUSY' });
    expect(await readFile(file('dist/index.html'), 'utf8')).toBe('<h1>First</h1>');
  } finally {
    const exited = once(holder, 'exit');

    holder.kill('SIGKILL');
    await exited;
  }
  await run();
  expect(await readFile(file('dist/index.html'), 'utf8')).toBe('<h1>Second</h1>');
});
