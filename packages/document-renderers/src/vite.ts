import { cp, mkdir } from 'node:fs/promises';
import { createReadStream, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import type { Plugin } from 'vite';
/** Provide local PDF.js resources for Vite's development server and build artifacts, and expose the Worker URL via the `virtual:artis-document-assets` directive. */
export function pdfAssetsPlugin(): Plugin {
  const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const folders = ['cmaps', 'standard_fonts', 'wasm'];
  let output = '';
  let copyBuildAssets = false;

  return {
    name: 'document-pdf-assets',
    resolveId(id) {
      if (id === 'virtual:artis-document-assets') {
        return '\0artis-document-assets';
      }
    },
    load(id) {
      if (id === '\0artis-document-assets') {
        return `import worker from ${JSON.stringify(resolve(root, 'build/pdf.worker.min.mjs') + '?url')}; export const pdfWorkerUrl = worker;`;
      }
    },
    configResolved(config) {
      copyBuildAssets = config.command === 'build' && config.mode !== 'test';
      output = resolve(config.root, config.build.outDir, 'pdfjs');
    },
    configureServer(server) {
      server.middlewares.use('/pdfjs', (request, response, next) => {
        const match = /^\/(cmaps|standard_fonts|wasm)\/([A-Za-z0-9_.-]+)$/.exec(request.url?.split('?')[0] ?? '');

        if (!match || !existsSync(resolve(root, match[1], match[2]))) {
          next();

          return;
        }
        response.setHeader('Content-Type', match[2].endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
        createReadStream(resolve(root, match[1], match[2])).on('error', () => { response.statusCode = 404; response.end(); }).pipe(response);
      });
    },
    async closeBundle() {
      if (!copyBuildAssets) {
        return;
      }
      await mkdir(output, { recursive: true });
      for (const folder of folders) {
        await cp(resolve(root, folder), resolve(output, folder), { recursive: true });
      }
    },
  };
}
