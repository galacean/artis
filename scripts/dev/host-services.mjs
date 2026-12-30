import path from 'node:path';
import { existsSync } from 'node:fs';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { backendConfig, backendEnvironment, localConfig, webConfigID, developmentEnvironment, connectPort } from '../service-config.mjs';
import { ensure, startProcess, pnpm, portOpen } from '../../packages/service-host/src/process-launcher.mjs';
import { identifyService } from './process-identity.mjs';
import { assertLocalDataAvailable } from './local-processes.mjs';
import { currentConnectSpec, existingConnect, startConnect } from './connect-launch.mjs';
import { WORKSPACE_PROTOCOL_VERSION } from '../../packages/workspace/src/protocol-version.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const context = { root, identify: identifyService };
const build = targets => ({ group: root, targets, async run(filters) {
  const child = startProcess('build', pnpm, ['--reporter', 'append-only', ...filters.flatMap(name => ['--filter', name]), 'build'], root);
  if ((await once(child, 'exit'))[0] !== 0) throw new Error('服务构建失败。');
} });
function webUnit(env) {
  const config = localConfig(env);
  return {
    ...context, id: 'local-web', portName: 'ARTIS_WEB_PORT', after: ['local-daemon'], specs: [{ label: 'Web', roles: ['Web'], port: config.web,
      targetPort: config.daemon, fingerprint: webConfigID(config.daemonURL, '', config.localNamespace) }],
    async start() {
      await ensure('local web', config.web, () => startProcess('local-web', pnpm, ['--filter', '@galacean/artis-agent-web', 'dev', '--host', '127.0.0.1', '--strictPort'], root, {
        ARTIS_WEB_PORT: String(config.web), ARTIS_PORT: String(config.daemon), ARTIS_AGENT_DATA_DIR: config.dataDirectory,
        VITE_ARTIS_SERVER_URL: '', ARTIS_SERVER_PROXY_TARGET: '',
      }));
    },
  };
}

export const services = [
  { id: 'local', default: true, resolve({ env }) {
    const config = localConfig(env);
    return { units: [{ ...context, id: 'local-daemon', portName: 'ARTIS_PORT',
      specs: [{ label: 'Local daemon', roles: ['Local daemon', 'App Service（持有数据目录）'], port: config.daemon,
        dataDirectory: config.dataDirectory, origin: config.webURL, workspaceProtocolVersion: WORKSPACE_PROTOCOL_VERSION }],
      build: build(['@galacean/artis-agent-daemon...']),
      prepare({ missing }) { if (missing) assertLocalDataAvailable(config.dataDirectory, root); },
      async start() {
        // Only this checkout's managed store may be archived automatically.
        const args = ['apps/daemon/dist/main.js'];
        if (config.dataDirectory === path.join(root, '.aa')) { args.push('--archive-legacy-data'); }
        await ensure('local daemon', config.daemon, () => startProcess('local-daemon', process.execPath, args, root, {
          ...env, ARTIS_WEB_PORT: String(config.web), ARTIS_PORT: String(config.daemon), ARTIS_AGENT_DATA_DIR: config.dataDirectory,
        }));
      },
    }, webUnit(env)] };
  } },
  { id: 'connect', default: true, async resolve({ env, options }) {
    const config = localConfig(env);
    const settings = { directory: path.resolve(options['connect-data-dir'] ?? path.join(root, '.aa/connect-demo')),
      port: connectPort(env), origin: config.connectAppURL, noOpen: options['no-open'], bin: env.ARTIS_CONNECT_BIN };
    const current = await currentConnectSpec(settings);
    const connector = { ...context, id: 'connect', after: ['local-web'],
      portName: 'ARTIS_CONNECT_PORT', configuredPort: settings.port,
      specs: current ? [current] : settings.port ? [{ label: 'Connect CLI', port: settings.port,
        async probe() { throw new Error('没有可核对的 Connect 实例记录。'); },
      }] : [],
      build: settings.bin ? undefined : build(['@galacean/artis-connect...']),
      async prepare() { return { build: !settings.bin && (!await existingConnect(context, settings) || !existsSync(path.join(root, 'apps/connect/dist/cli.js'))) }; },
      async start() {
        await startConnect(context, settings);
        const ready = await currentConnectSpec(settings);
        if (ready) connector.specs = [{ ...ready, requestedPort: connector.specs[0]?.requestedPort }];
      },
    };
    return { units: [webUnit(env), connector] };
  } },
  { id: 'opensandbox', default: true, resolve({ env }) {
    const settings = { ...backendEnvironment(), ...env };
    const config = backendConfig(settings);
    const dataDirectory = path.resolve(settings.ARTIS_BACKEND_DATA_DIR || path.join(root, '.aa/open-backend'));
    const tokenFile = path.join(dataDirectory, 'access-token');
    const backend = { label: 'OpenSandbox backend', roles: ['OpenSandbox backend'], port: config.backend, runtime: 'opensandbox-codex',
      dataDirectory, token: settings.ARTIS_BACKEND_ACCESS_TOKEN, origin: config.backendWebURL, workspaceProtocolVersion: WORKSPACE_PROTOCOL_VERSION };
    const proxy = { label: 'OpenSandbox App', roles: ['App 代理'], port: config.backendWeb, proxyRuntime: 'opensandbox-codex',
      targetPort: config.backend, fingerprint: webConfigID('/artis-api', config.backendURL) };
    return {
      unavailable: !settings.OPEN_SANDBOX_DOMAIN || !settings.OPEN_SANDBOX_API_KEY ? '缺少 OPEN_SANDBOX_DOMAIN 或 OPEN_SANDBOX_API_KEY。' : undefined,
      canReuse: () => portOpen(config.backend),
      units: [{ ...context, id: 'opensandbox-backend', portName: 'ARTIS_BACKEND_PORT', specs: [backend], build: build(['@galacean/artis-agent-backend...']),
        prepare({ missing }) { if (missing) assertLocalDataAvailable(dataDirectory, root); },
        async start() { await ensure(backend.label, config.backend, () => startProcess('opensandbox-backend', process.execPath, ['apps/backend/dist/main.js'], root, { ...settings, ARTIS_BACKEND_DATA_DIR: dataDirectory })); },
      }, { ...context, id: 'opensandbox-web', portName: 'ARTIS_BACKEND_WEB_PORT', after: ['opensandbox-backend'], specs: [proxy], async start() {
        await ensure(proxy.label, config.backendWeb, () => startProcess('opensandbox-app', process.execPath, [
          'scripts/start-service-app.mjs', '--backend', config.backendURL, '--token-file', tokenFile, '--port', String(config.backendWeb),
        ], root, { ARTIS_SERVER_PROXY_AUTH_TOKEN: settings.ARTIS_BACKEND_ACCESS_TOKEN }));
      } }],
    };
  } },
];

export const hostEnvironment = developmentEnvironment;
