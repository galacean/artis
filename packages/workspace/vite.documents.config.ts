import { defineConfig } from 'vite';

// Keep the package validator in the CLI bundle so sandbox installs need no App packages.
// Share the document parser and keep Vite and WorkspaceError supplied by the runtime.
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'node24',
    minify: false,
    license: { fileName: 'document-licenses.md' },
    lib: {
      entry: {
        'document-dependencies': 'src/document-dependencies.ts',
        'node/documents': 'src/node/documents.ts',
        'node/pack-viewer': 'src/node/pack-viewer.ts',
      },
      formats: ['es'],
      fileName: (_format, name) => name + '.js',
    },
    rolldownOptions: { external: [/^node:/, '../protocol.js', 'vite'] },
  },
});
