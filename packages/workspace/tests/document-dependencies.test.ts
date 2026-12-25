import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { validateDocumentDependencies } from '../src/node/documents';
import type { CanvasItem, Resource } from '../src/protocol';

it('ignores bundled JS strings while still checking real HTML and CSS dependencies', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'document-dependencies-'));
  const items: CanvasItem[] = [{ id: 'document', type: 'card', property: {}, extension: { artisWorkspace: { kind: 'document', source: 'index.html', files: ['index.html', 'app.js', 'style.css'] } } }];
  const resources: Resource[] = ['index.html', 'app.js', 'style.css'].map(path => ({ path, hash: 'a'.repeat(64), size: 1, mediaType: 'text/plain' }));

  try {
    await writeFile(path.join(directory, 'index.html'), `<script>const example = 'url(type) <img src="not-a-real-resource">';</script><script src="./app.js"></script><link href="./style.css">`);
    await writeFile(path.join(directory, 'app.js'), `const sample = "url(not-a-real-resource)";`);
    await writeFile(path.join(directory, 'style.css'), '/* url(comment-only.png) */ body {color:green}');
    await expect(validateDocumentDependencies(directory, items, resources)).resolves.toBeUndefined();
    for (const html of ['<script src="./missing.js"></script>', '<style>body{background:url(./missing.png)}</style>', '<img style="background:url(./missing.png)">', '<script src="https://cdn.test/lib.js"></script>']) {
      await writeFile(path.join(directory, 'index.html'), html);
      await expect(validateDocumentDependencies(directory, items, resources)).rejects.toMatchObject({ code: 'DOCUMENT_DEPENDENCY' });
    }
    await writeFile(path.join(directory, 'index.html'), '<link href="./style.css">');
    await writeFile(path.join(directory, 'style.css'), '@import "missing.css";');
    await expect(validateDocumentDependencies(directory, items, resources)).rejects.toMatchObject({ code: 'DOCUMENT_DEPENDENCY' });
  } finally { await rm(directory, { recursive: true, force: true }); }
});

it('checks inline scripts and module imports against the current document package', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'document-script-dependencies-'));
  const files = ['index.html', 'main.js', 'library.js'];
  const items: CanvasItem[] = [{ id: 'document', type: 'card', property: {}, extension: { artisWorkspace: { kind: 'document', source: 'index.html', files } } }];
  const resources: Resource[] = [...files, 'outside.js'].map(path => ({ path, hash: 'a'.repeat(64), size: 1, mediaType: 'text/javascript' }));

  try {
    await writeFile(path.join(directory, 'index.html'), '<script type="module" src="./main.js"></script><script type="application/json">{"url":"https://example.test"}</script>');
    await writeFile(path.join(directory, 'library.js'), 'export const label = "local";');
    await writeFile(path.join(directory, 'main.js'), 'import {label} from "./library.js"; import("./library.js"); document.body.textContent = label;');
    await expect(validateDocumentDependencies(directory, items, resources)).resolves.toBeUndefined();
    for (const source of [
      'import "https://cdn.test/library.js";', 'import "three";', 'import("./missing.js");',
      'import("./outside.js");', 'fetch("https://cdn.test/data");', 'import(variable);',
    ]) {
      await writeFile(path.join(directory, 'main.js'), source);
      await expect(validateDocumentDependencies(directory, items, resources)).rejects.toMatchObject({ code: 'DOCUMENT_DEPENDENCY' });
    }
    await writeFile(path.join(directory, 'main.js'), 'export const ready = true;');
    await writeFile(path.join(directory, 'index.html'), '<script type="module">import("https://cdn.test/library.js");</script>');
    await expect(validateDocumentDependencies(directory, items, resources)).rejects.toMatchObject({ code: 'DOCUMENT_DEPENDENCY' });
  } finally { await rm(directory, { recursive: true, force: true }); }
});
