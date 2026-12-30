import { randomUUID } from 'node:crypto';
import { LOOPBACK, createConnectLaunchURL, CONNECT_PROTOCOL_VERSION, parseConnectAppURL } from '@galacean/artis-app-protocol';
import { startDaemonServer } from '../server.js';
import type { DaemonServerOptions } from '../server.js';
import { ConnectSessions } from './sessions.js';
import { createConnectAccessPolicy } from './access-policy.js';

export { startWithDataRecovery, LocalDataError } from '../data-recovery.js';
export type { Recovery } from '../data-recovery.js';

export async function startConnectedDaemon(options: Omit<DaemonServerOptions, 'host' | 'accessPolicy' | 'allowedOrigins'> & {
  appURL: string;
  persistentId?: string;
  version?: string;
}) {
  const appURL = parseConnectAppURL(options.appURL);
  const sessions = new ConnectSessions(appURL.origin, `artis-local:${options.persistentId ?? randomUUID()}`);
  let serviceURL = '';
  const server = await startDaemonServer({
    ...options,
    host: LOOPBACK,
    port: options.port ?? 0,
    accessPolicy: ({ toolTokens }) => createConnectAccessPolicy({ sessions, toolTokens, serviceURL: () => serviceURL, version: options.version ?? '0.0.1' }),
  });

  serviceURL = server.url;
  let closing: Promise<void> | undefined;

  return {
    ...server,
    instanceId: sessions.instanceId,
    namespace: sessions.namespace,
    controlToken: sessions.controlToken,
    launchURL: () => createConnectLaunchURL(appURL.href, { protocolVersion: CONNECT_PROTOCOL_VERSION, serviceURL, ticket: sessions.issue() }),
    close: (): Promise<void> => {
      closing ??= (async () => { sessions.close(); await server.close(); })();

      return closing;
    },
  };
}
