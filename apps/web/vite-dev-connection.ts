import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import type { UserConfig } from 'vite';
import { localConfig, webConfig, webConfigID, webConfigPath } from '../../scripts/service-config.mjs';

// A proxy uses its own connection. An unrelated local daemon configuration must not block it.
export function devConnection(mode: string): UserConfig {
  const testing = mode === 'test';
  const configured = testing ? undefined : loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_').VITE_ARTIS_SERVER_URL?.trim();
  const proxy = testing ? undefined : process.env.ARTIS_SERVER_PROXY_TARGET;
  const token = process.env.ARTIS_SERVER_PROXY_AUTH_TOKEN;
  const local = configured ? undefined : localConfig(testing ? {} : undefined);
  const baseURL = local?.daemonURL ?? configured ?? '';
  const namespace = local?.localNamespace ?? '';
  const fingerprint = webConfigID(baseURL, proxy, namespace);

  return {
    define: { __ARTIS_DEV_CONNECTION__: JSON.stringify({ baseURL, namespace }) },
    plugins: [{
      name: 'artis-dev-connection',
      configureServer(server) {
        server.middlewares.use(webConfigPath, (_request, response) => {
          response.setHeader('Cache-Control', 'no-store');
          response.end(fingerprint);
        });
      },
    }],
    server: {
      host: true,
      port: local?.web ?? webConfig().web,
      strictPort: true,
      allowedHosts: process.env.ARTIS_APP_ALLOWED_HOSTS?.split(',').filter(Boolean),
      proxy: proxy ? {
        '/artis-api': {
          target: proxy,
          changeOrigin: true,
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          rewrite: path => path.replace(/^\/artis-api/, ''),
        },
      } : undefined,
    },
  };
}
