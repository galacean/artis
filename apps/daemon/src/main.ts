#!/usr/bin/env node
import { localWebOrigins, servicePort } from '@galacean/artis-app-protocol';
import { LOCAL_HOST_DEFAULTS } from './defaults.js';
import { startWithDataRecovery } from './data-recovery.js';
import { startDaemonServer } from './server.js';

// The codex runtime's Seatbelt sandbox can reach the daemon only on a
// non-loopback address, so the dev daemon binds all interfaces by default and
// the codex runtime's shell children target `daemon.agentUrl`. Set
// ARTIS_DAEMON_HOST=127.0.0.1 to restrict the daemon back to loopback.
const webPort = servicePort(process.env.ARTIS_WEB_PORT, LOCAL_HOST_DEFAULTS.webPort, 'ARTIS_WEB_PORT');
const start = () => startDaemonServer({
  port: servicePort(process.env.ARTIS_PORT, LOCAL_HOST_DEFAULTS.port, 'ARTIS_PORT', { allowEphemeral: true }),
  allowedOrigins: localWebOrigins(webPort),
  host: process.env.ARTIS_DAEMON_HOST ?? '0.0.0.0',
});

// The repository launcher opts in only for its default .aa store.
const managed = process.env.ARTIS_AGENT_DATA_DIR;
const daemon = managed !== undefined && process.argv.includes('--archive-legacy-data')
  ? await startWithDataRecovery(managed, start, {
    confirm: async () => true,
    archived: backup => console.warn(`[local] 开发版项目已备份到 ${backup}，正在启动新的工作空间。`),
  })
  : await start();

console.info(`artis-agent daemon listening at ${daemon.url}`);
console.info(`artis-agent agent-facing url at ${daemon.agentUrl}`);

let closing = false;
const close = (): void => {
  if (closing) {
    return;
  }
  closing = true;
  void daemon.close().finally(() => process.exit(0));
};

process.once('SIGINT', close);
process.once('SIGTERM', close);
