import { normalizeBase } from '@galacean/docs-site';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { siteConfig } from '../scripts/service-config.mjs';

export default defineConfig(({ command }) => {
  const dev = command === 'serve' ? siteConfig() : undefined;
  const pagesConfig = command === 'build' && process.env.ARTIS_PAGES_DOCS_CONFIG;

  return {
    define: { __ARTIS_DEV_APP_URL__: JSON.stringify(dev ? dev.connectAppURL + '/' : '') },
    plugins: [react()],
    base: normalizeBase(process.env['SITE_BASE_PATH'] ?? '/'),
    resolve: {
      tsconfigPaths: true,
      dedupe: ['react', 'react-dom', 'highlight.js'],
      alias: pagesConfig ? [{ find: /^(?:\.\.?\/)+docs\.config\.json$/, replacement: pagesConfig }] : [],
    },
    server: { host: true, port: dev?.site, strictPort: true },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      assetsInlineLimit: 0,
      target: ['chrome110', 'edge110', 'firefox110', 'safari16.4'],
    },
  };
});
