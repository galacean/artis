import { defineConfig } from 'vitest/config';
import { siteConfig } from '../scripts/service-config.mjs';

export default defineConfig({
  define: { __ARTIS_DEV_APP_URL__: JSON.stringify(siteConfig({}).connectAppURL + '/') },
  resolve: { tsconfigPaths: true, dedupe: ['react'] },
  test: { environment: 'node' },
});
