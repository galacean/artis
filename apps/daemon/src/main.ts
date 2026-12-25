#!/usr/bin/env node
import { localWebOrigins, servicePort } from '@galacean/artis-app-protocol';
import { LOCAL_HOST_DEFAULTS } from './defaults.js';
import { startDaemonServer } from './server.js';

// The codex runtime's Seatbelt sandbox can reach the daemon only on a
// non-loopback address, so the dev daemon binds all interfaces by default and
// the codex runtime's shell children target `daemon.agentUrl`. Set
// ARTIS_DAEMON_HOST=127.0.0.1 to restrict the daemon back to loopback.
const webPort = servicePort(process.env.ARTIS_WEB_PORT, LOCAL_HOST_DEFAULTS.webPort, 'ARTIS_WEB_PORT');
const daemon = await startDaemonServer({
  port: servicePort(process.env.ARTIS_PORT, LOCAL_HOST_DEFAULTS.port, 'ARTIS_PORT', { allowEphemeral: true }),
  allowedOrigins: localWebOrigins(webPort),
  host: process.env.ARTIS_DAEMON_HOST ?? '0.0.0.0',
});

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
