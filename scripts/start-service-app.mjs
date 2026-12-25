import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { OPEN_HOST_DEFAULTS } from '../apps/backend/src/defaults.ts';
import { backendEnvironment } from './service-config.mjs';
import { httpOrigin, LOOPBACK, servicePort, serviceBaseURL } from '../packages/app-protocol/src/service-address.ts';
const option = (name) => {
  const index = process.argv.indexOf('--' + name);
  return index < 0 ? undefined : process.argv[index + 1];
};
const backend = option('backend');
const tokenFile = option('token-file');
const port = servicePort(option('port') ?? backendEnvironment().ARTIS_BACKEND_WEB_PORT, OPEN_HOST_DEFAULTS.webPort, '--port');
// A trusted browser hostname may resolve to loopback. The credential proxy always binds loopback.
const browserHost = option('browser-host') ?? option('host') ?? LOOPBACK;
const browserURL = httpOrigin(browserHost, port);
if (!backend || !tokenFile)
  throw new Error(
    'Usage: node scripts/start-service-app.mjs --backend <URL> --token-file <path> [--port <port>] [--browser-host <hostname>]',
  );
const token = process.env.ARTIS_SERVER_PROXY_AUTH_TOKEN || (await readFile(tokenFile, 'utf8')).trim();
const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', LOOPBACK, '--port', String(port), '--strictPort'], {
  cwd: new URL('../apps/web/', import.meta.url),
  env: {
    ...process.env,
    VITE_ARTIS_SERVER_URL: '/artis-api',
    ARTIS_SERVER_PROXY_TARGET: serviceBaseURL(backend),
    ARTIS_SERVER_PROXY_AUTH_TOKEN: token,
    ARTIS_APP_ALLOWED_HOSTS: browserHost,
  },
  stdio: 'inherit',
});
process.once('SIGINT', () => child.kill('SIGINT'));
process.once('SIGTERM', () => child.kill('SIGTERM'));
child.once('exit', (code) => {
  process.exitCode = code ?? 1;
});
console.info(`App service connection: ${browserURL}/ (backend ${backend})`);
