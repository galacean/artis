import { readdirSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

const e2eRoot = path.resolve(__dirname, 'tests/e2e');
const casesRoot = path.resolve(e2eRoot, 'cases');
const caseInputs = Object.fromEntries(
  readdirSync(casesRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .sort((left, right) => left.name.localeCompare(right.name))
    .map(entry => [`case-${entry.name}`, path.resolve(casesRoot, entry.name, 'index.html')]),
);

export default defineConfig({
  root: e2eRoot,
  server: {
    host: '127.0.0.1',
    port: 4101,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4101,
    strictPort: true,
  },
  build: {
    outDir: path.resolve(__dirname, 'tests/e2e/.artifacts'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: path.resolve(e2eRoot, 'index.html'),
        ...caseInputs,
      },
    },
  },
});
