import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { LOCAL_HOST_DEFAULTS } from '../apps/daemon/src/defaults.ts';
import { OPEN_HOST_DEFAULTS } from '../apps/backend/src/defaults.ts';
import { httpOrigin, LOOPBACK, servicePort } from '../packages/app-protocol/src/service-address.ts';

const root = fileURLToPath(new URL('../', import.meta.url));

export function localEnvironment(file = '../.env.local') {
  try { return parseEnv(readFileSync(new URL(file, import.meta.url), 'utf8')); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return {};
  }
}

export function developmentEnvironment() {
  return { ...localEnvironment(), ...process.env };
}

export function backendEnvironment() {
  return { ...localEnvironment('../apps/backend/.env'), ...developmentEnvironment() };
}

export function webConfig(env = developmentEnvironment()) {
  const web = servicePort(env.ARTIS_WEB_PORT, LOCAL_HOST_DEFAULTS.webPort, 'ARTIS_WEB_PORT');

  return { web, webURL: httpOrigin(LOOPBACK, web), connectAppURL: httpOrigin('localhost', web) };
}

export function siteConfig(env = developmentEnvironment()) {
  return { ...webConfig(env), site: servicePort(env.ARTIS_SITE_PORT, 8000, 'ARTIS_SITE_PORT') };
}

export function localConfig(env = developmentEnvironment()) {
  const daemon = servicePort(env.ARTIS_PORT, LOCAL_HOST_DEFAULTS.port, 'ARTIS_PORT');
  const dataDirectory = resolve(root, env.ARTIS_AGENT_DATA_DIR || '.aa');

  return {
    ...webConfig(env), daemon, dataDirectory, daemonURL: httpOrigin(LOOPBACK, daemon),
    localNamespace: 'artis-local:' + createHash('sha256').update(dataDirectory).digest('hex').slice(0, 24),
  };
}

export function backendConfig(env = backendEnvironment()) {
  const backend = servicePort(env.ARTIS_BACKEND_PORT, OPEN_HOST_DEFAULTS.port, 'ARTIS_BACKEND_PORT');
  const backendWeb = servicePort(env.ARTIS_BACKEND_WEB_PORT, OPEN_HOST_DEFAULTS.webPort, 'ARTIS_BACKEND_WEB_PORT');

  return { backend, backendWeb, backendURL: httpOrigin(LOOPBACK, backend), backendWebURL: httpOrigin(LOOPBACK, backendWeb) };
}

export function connectPort(env = developmentEnvironment()) {
  return servicePort(env.ARTIS_CONNECT_PORT, 0, 'ARTIS_CONNECT_PORT');
}

export function servicePorts(env = backendEnvironment()) {
  const { web, daemon } = localConfig(env);
  const { backendWeb, backend } = backendConfig(env);

  return [[web, 'Web'], [daemon, 'Local daemon'], [backendWeb, 'OpenSandbox App'], [backend, 'OpenSandbox backend']];
}

export const webConfigPath = '/__artis/dev-connection';

// A dev-only fingerprint distinguishes two checkouts or proxy targets. Never return secrets.
export function webConfigID(baseURL, proxyTarget = '', namespace = '') {
  return createHash('sha256').update(JSON.stringify([baseURL, proxyTarget, namespace])).digest('hex');
}

export async function verifyWebConnection(webURL, fingerprint) {
  const response = await fetch(new URL(webConfigPath, webURL), { redirect: 'error', signal: AbortSignal.timeout(4000) });
  if (!response.ok || await response.text() !== fingerprint) {
    throw Object.assign(new Error('Web 的连接目标或配置不一致。请停止旧进程或换端口。'), { mismatch: true });
  }
}
