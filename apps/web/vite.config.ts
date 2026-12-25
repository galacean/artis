import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { version } from './package.json';
import { productConfig } from './product.config';
import { productHTMLPlugin } from './vite-plugin-product-theme';
import { pdfAssetsPlugin } from '../../packages/document-renderers/src/vite';
import { devConnection } from './vite-dev-connection';
import { connectTag } from './shared/connect-distribution';

const app = defineConfig({
  base: process.env.ARTIS_APP_BASE_PATH ?? './',
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __ARTIS_DEV_CONNECTION__: 'null',
    __ARTIS_CONNECT_TAG__: JSON.stringify(connectTag(process.env.ARTIS_CONNECT_TAG) ?? ''),
  },
  plugins: [react(), productHTMLPlugin(productConfig), pdfAssetsPlugin()],
  resolve: { tsconfigPaths: true, dedupe: ['react', 'react-dom'] },
  build: {
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        sessionTrace: fileURLToPath(new URL('./session-trace.html', import.meta.url)),
      },
    },
  },
});

export default defineConfig(({ command, mode }) =>
  mode === 'core' ? mergeConfig(app, {
    resolve: { alias: [
      { find: /^\.\/official-entries$/, replacement: fileURLToPath(new URL('./src/shared/empty-entries.ts', import.meta.url)) },
      { find: /^\.\/workspace-plugins$/, replacement: fileURLToPath(new URL('./src/app/core-workspace-plugins.ts', import.meta.url)) },
    ] },
    build: { outDir: 'dist-core' },
    plugins: [{
      name: 'check-core-imports',
      enforce: 'pre',
      resolveId(id: string) {
        if (id.startsWith('@galacean/artis-plugins')) { throw new Error('Core build imports a business plugin: ' + id); }
      },
    }],
  }) : command === 'serve' ? mergeConfig(app, devConnection(mode)) : app,
);
