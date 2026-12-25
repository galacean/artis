import { createOfficialServerPlugins } from '@galacean/artis-plugins/server';
import { LOOPBACK } from '@galacean/artis-app-protocol';
import os from 'node:os';
import { startAppServer } from '@galacean/artis-app-server';
import type { AppServerOptions, AppServer } from '@galacean/artis-app-server';
import { LocalWorkspaceProvider } from '@galacean/artis-workspace/node';
import { resolveWorkspaceDirectory } from '@galacean/artis-app-server/workspace';
import { createHostToolRegistry } from '@galacean/artis-app-server/tools';
import type { HostToolRegistry } from '@galacean/artis-app-server/tools';
import { createDaemonRuntimes } from './runtimes/index.js';
import { createLocalRequestGuardOptions, requireLocalRequest } from './http/local-request-guard.js';

export type DaemonServerOptions = Omit<AppServerOptions, 'accessPolicy' | 'configure' | 'defaultWorkspaceProvider'> & {
  allowedOrigins?: string[];
  accessPolicy?: AppServerOptions['accessPolicy'];
};
export type DaemonServer = AppServer;

export function startDaemonServer(options: DaemonServerOptions = {}): Promise<DaemonServer> {
  const host = options.host ?? process.env.ARTIS_DAEMON_HOST ?? LOOPBACK;
  const lan = Object.values(os.networkInterfaces()).flat().find(entry => entry?.family === 'IPv4' && !entry.internal)?.address;
  const hostToolsRef: { current?: HostToolRegistry } = {};

  return startAppServer({
  plugins: createOfficialServerPlugins(),
    ...options,
    host,
    diagnostics: true,
    agentHost: options.agentHost ?? process.env.ARTIS_AGENT_HOST ?? (host === '0.0.0.0' || host === '::' ? lan : host),
    accessPolicy: options.accessPolicy ?? (({ toolTokens }) => requireLocalRequest(createLocalRequestGuardOptions(options.allowedOrigins, toolTokens))),
    defaultWorkspaceProvider: 'local',
    configure: context => ({
      workspaceProviders: { local: new LocalWorkspaceProvider(identity => resolveWorkspaceDirectory(identity, context.dataDirectory)) },
      runtimes: createDaemonRuntimes(context, () => hostToolsRef.current),
    }),
    configureHostTools: services => {
      const registry = createHostToolRegistry(services);

      hostToolsRef.current = registry;

      return registry;
    },
  });
}
