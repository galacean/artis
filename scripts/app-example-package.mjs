import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';
import { assetPattern, idPattern, isExampleURL, maxArchiveBytes, readExampleArchive, validateCatalog } from '../packages/app-server/src/examples/format.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const work = path.join(root, 'tmp/app-examples');
const catalogFile = path.join(root, 'packages/app-server/src/examples/catalog.json');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function inspectProject(bytes) {
  const files = readExampleArchive(bytes);
  const copy = JSON.parse(Buffer.from(files['copy.json']).toString('utf8'));
  if (!copy.project?.en?.trim() || !copy.description?.en?.trim()) throw new Error('Missing project title or description in copy.json.');
  const { items } = JSON.parse(Buffer.from(files['project.json']).toString('utf8'));
  if (!Array.isArray(items) || !items.length) throw new Error('Missing canvas in project.json');
  const nodes = new Map(items.map(item => [item.id, item]));
  if (items.length !== nodes.size) throw new Error('Duplicate item in project.json');
  for (const item of items) {
    if (item.parentId && !nodes.get(item.parentId)?.property.children?.includes(item.id)) throw new Error(`Missing parent for ${item.id}`);
    if (item.property.children?.some(child => nodes.get(child)?.parentId !== item.id)) throw new Error(`Invalid children for ${item.id}`);
    for (const name of [item.asset, ...(item.view?.files ?? [])].filter(Boolean)) {
      for (const lang of ['zh', 'zh-TW', 'en']) {
        const file = name.replace(/{{([\w-]+)}}/g, (_, key) => copy[key]?.[lang] ?? copy[key]?.en);
        if (!files['assets/' + file]) throw new Error(`Missing asset ${file}`);
      }
    }
  }
  for (const [name, content] of Object.entries(files)) {
    if (name !== 'project.json' && !/\.(html|svg|txt)$/.test(name)) continue;
    for (const [, key] of Buffer.from(content).toString('utf8').matchAll(/{{([\w-]+)}}/g)) {
      if (!copy[key]?.en?.trim()) throw new Error(`Missing copy ${key}`);
    }
  }
  return { bytes, files, copy };
}

function validateReference(ref) {
  if (!ref || typeof ref.url !== 'string' || typeof ref.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(ref.sha256) || !Number.isSafeInteger(ref.size) || ref.size < 1 || ref.size > maxArchiveBytes) {
    throw new Error('Expected a URL, SHA-256 and size.');
  }
  if (!isExampleURL(ref.url)) {
    throw new Error('Use a permanent HTTPS URL without credentials, query or fragment.');
  }
}

async function download(ref) {
  const response = await fetch(ref.url, { redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > ref.size) {
    await response.body?.cancel();
    throw new Error(`Cannot download ${ref.url} (HTTP ${response.status})`);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > ref.size) throw new Error('Oversized download.');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (size !== ref.size || hash(bytes) !== ref.sha256) throw new Error(`Invalid size or SHA-256 for ${ref.url}`);
  return bytes;
}

/** The cache contains only verified archives. Local edits never leak into a release build. */
export async function loadProject(ref, cache = path.join(work, 'cache')) {
  validateReference(ref);
  const file = path.join(cache, ref.sha256 + '.zip');
  const cached = await readFile(file).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (cached?.length === ref.size && hash(cached) === ref.sha256) return inspectProject(cached);

  const bytes = await download(ref);
  const project = inspectProject(bytes);
  await mkdir(cache, { recursive: true });
  const temporary = file + '.' + randomUUID();
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, file);
  } finally { await rm(temporary, { force: true }); }
  return project;
}

export async function prepareProject(directory) {
  const contents = {};
  for (const name of ['project.json', 'copy.json', 'cover.webp']) {
    contents[name] = await readFile(path.join(directory, name));
  }
  const entries = await readdir(path.join(directory, 'assets'), { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : 1)) {
    if (entry.name.startsWith('.')) continue;
    if (!entry.isFile() || !assetPattern.test(entry.name)) throw new Error(`Unexpected asset: ${entry.name}`);
    contents['assets/' + entry.name] = await readFile(path.join(directory, 'assets', entry.name));
  }
  const bytes = zipSync(contents, { level: 6, mtime: new Date(2000, 0, 1) });
  return inspectProject(bytes);
}

export async function pinProject(directory, archive, cover) {
  const { bytes, files, copy } = await prepareProject(directory);
  const image = files['cover.webp'];
  const sha256 = hash(bytes);
  const size = bytes.length;
  const zipRef = { url: archive, size, sha256 };
  const imageRef = { url: cover, size: image.length, sha256: hash(image) };
  validateReference(zipRef);
  validateReference(imageRef);
  // Verify both published URLs independently of the maintainer's local cache.
  await Promise.all([download(zipRef), download(imageRef)]);
  return { title: copy.project, description: copy.description, cover, archive, size, sha256 };
}

async function manage(action, id, archive, cover) {
  const catalog = JSON.parse(await readFile(catalogFile, 'utf8'));
  const entry = catalog.examples.find(example => example.id === id);
  if (!entry || !idPattern.test(id) || !['restore', 'pack', 'pin'].includes(action)) {
    throw new Error('Usage: pnpm examples <restore|pack|pin> <example-id> [zip-url cover-url]');
  }
  const directory = path.join(work, 'edit', id);
  if (action === 'restore') {
    const { files } = await loadProject({ url: entry.archive, size: entry.size, sha256: entry.sha256 });
    await mkdir(path.dirname(directory), { recursive: true });
    // An existing working copy may contain unpublished changes.
    await mkdir(directory);
    await mkdir(path.join(directory, 'assets'));
    for (const [name, bytes] of Object.entries(files)) await writeFile(path.join(directory, name), bytes);
    console.info('Restored', directory);
    return;
  }

  if (action === 'pack') {
    const { bytes, files } = await prepareProject(directory);
    const image = files['cover.webp'];
    for (const [ext, content] of [['zip', bytes], ['webp', image]]) {
      const file = path.join(work, id + '-' + hash(content).slice(0, 16) + '.' + ext);
      await writeFile(file, content);
      console.info('Publish to a public HTTPS host:', file);
    }
    return;
  }

  Object.assign(entry, await pinProject(directory, archive, cover));
  validateCatalog(catalog);
  await writeFile(catalogFile, JSON.stringify(catalog, null, 2) + '\n');
  console.info('Verified and pinned', id);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await manage(...process.argv.slice(2));
}
