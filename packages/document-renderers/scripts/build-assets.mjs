import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { build as buildLibrary } from 'vite';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Bundle only glTF conversion. Keep the host's GE runtime shared across all
// readers and keep the converter's Node tools out of standalone installs.
await buildLibrary({
  configFile: false, envDir: false, publicDir: false,
  build: {
    emptyOutDir: false,
    target: 'es2022',
    lib: { entry: 'src/model-resources.ts', formats: ['es'], fileName: () => 'model-resources.js' },
    rolldownOptions: { external: ['./model-framing.js'], output: { minify: true } },
    license: { fileName: 'model-licenses.md' },
  },
});

// Ship one browser worker. Vite recognizes the same Worker constructor used by
// readers.tsx and keeps this entry separate from the main renderer bundle.
await buildLibrary({
  configFile: false, envDir: false, publicDir: false,
  build: {
    emptyOutDir: false,
    target: 'es2022',
    lib: {
      entry: fileURLToPath(new URL('../src/spreadsheet-worker.js', import.meta.url)),
      formats: ['es'], fileName: () => 'spreadsheet-worker.js',
    },
    rolldownOptions: { output: { minify: true } },
  },
});

function assertBrowserBundle(file, source) {
  const forbidden = /(?:require\s*\(\s*['"](?:node:)?(?:fs|path)['"]\s*\)|from\s*['"](?:node:)?(?:fs|path)['"]|import\s*\(\s*['"](?:node:)?(?:fs|path)['"]\s*\))/g;
  const match = forbidden.exec(source);

  if (match) { throw new Error(`${file} contains a Node-only ${match[0]}. Browser bundles must not depend on fs or path.`); }
}

const modelBundle = fileURLToPath(new URL('../dist/model-resources.js', import.meta.url));

assertBrowserBundle(modelBundle, await readFile(modelBundle, 'utf8'));
const require = createRequire(import.meta.url);
await copyFile(require.resolve('exceljs/LICENSE'), new URL('../dist/LICENSE.exceljs', import.meta.url));
await copyFile(require.resolve('jszip/LICENSE.markdown'), new URL('../dist/LICENSE.jszip', import.meta.url));
await copyFile(new URL('../src/client.d.ts', import.meta.url), new URL('../dist/client.d.ts', import.meta.url));
const css = await Promise.all(['reader.css', 'documents.css', 'attachment.css', 'model.css'].map(name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8')));
await writeFile(new URL('../dist/styles.css', import.meta.url), css.join('\n'));
