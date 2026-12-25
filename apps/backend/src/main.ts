import { createOfficialServerPlugins } from '@galacean/artis-plugins/server';
import { localWebOrigins, servicePort, LOOPBACK } from '@galacean/artis-app-protocol';
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { startAppServer, createHostToolRegistry, createTokenAccessPolicy } from '@galacean/artis-app-server';
import { OpenSandboxHost } from '@galacean/artis-sandbox-opensandbox';
import { OPEN_HOST_DEFAULTS } from './defaults.js';

const required = (name: string): string => {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is required.`);
  }

  return value;
};
const data = path.resolve(process.env.ARTIS_BACKEND_DATA_DIR ?? '.aa/open-backend');

await mkdir(data, { recursive: true });
const secretFile = path.join(data, 'access-token');
const secret =
  process.env.ARTIS_BACKEND_ACCESS_TOKEN ??
  (await readFile(secretFile, 'utf8').catch(async () => {
    const token = randomBytes(32).toString('hex');

    await writeFile(secretFile, token, { mode: 0o600 });

    return token;
  }));
const server = await startAppServer({
  plugins: createOfficialServerPlugins(),
  host: process.env.ARTIS_BACKEND_HOST ?? LOOPBACK,
  port: servicePort(process.env.ARTIS_BACKEND_PORT, OPEN_HOST_DEFAULTS.port, 'ARTIS_BACKEND_PORT', { allowEphemeral: true }),
  dataDirectory: data,
  defaultWorkspaceProvider: 'opensandbox',
  publicURL: process.env.ARTIS_BACKEND_PUBLIC_URL,
  accessPolicy: createTokenAccessPolicy(
    secret,
    process.env.ARTIS_BACKEND_ORIGINS?.split(',').map(origin => origin.trim()).filter(Boolean)
      ?? localWebOrigins(servicePort(process.env.ARTIS_BACKEND_WEB_PORT, OPEN_HOST_DEFAULTS.webPort, 'ARTIS_BACKEND_WEB_PORT')),
  ),
  configure: ({ database, agentSessions }) => {
    database.db.exec(
      'CREATE TABLE IF NOT EXISTS sandbox_sessions(project_id TEXT,workspace_id TEXT,sandbox_id TEXT,PRIMARY KEY(project_id,workspace_id));',
    );
    const host = new OpenSandboxHost({
      connection: {
        domain: required('OPEN_SANDBOX_DOMAIN'),
        protocol: process.env.OPEN_SANDBOX_PROTOCOL === 'https' ? 'https' : 'http',
        apiKey: required('OPEN_SANDBOX_API_KEY'),
        useServerProxy: true,
      },
      image: process.env.ARTIS_SANDBOX_IMAGE ?? 'artis-agent:dev',
      sandboxEnv: {
        ...(process.env.ARTIS_SANDBOX_PROXY
          ? {
              HTTP_PROXY: process.env.ARTIS_SANDBOX_PROXY,
              HTTPS_PROXY: process.env.ARTIS_SANDBOX_PROXY,
              ALL_PROXY: process.env.ARTIS_SANDBOX_PROXY,
              NO_PROXY: process.env.ARTIS_SANDBOX_NO_PROXY ?? 'localhost,127.0.0.1,::1,192.168.0.0/16',
            }
          : {}),
      },
      ...(process.env.ARTIS_CODEX_AUTH_FILE
        ? { credentials: { authFile: process.env.ARTIS_CODEX_AUTH_FILE, configFile: process.env.ARTIS_CODEX_CONFIG_FILE } }
        : {}),
      load: (projectId, workspaceId) =>
        (
          database.db
            .prepare('SELECT sandbox_id AS id FROM sandbox_sessions WHERE project_id=? AND workspace_id=?')
            .get(projectId, workspaceId) as { id: string } | undefined
        )?.id,
      save: (projectId, workspaceId, id) => {
        database.db.prepare('INSERT OR REPLACE INTO sandbox_sessions VALUES(?,?,?)').run(projectId, workspaceId, id);
      },
      sessionStore: agentSessions,
    });

    return { runtimes: [host.runtime()], workspaceProviders: { opensandbox: host.provider } };
  },
  configureHostTools: createHostToolRegistry,
});

console.info(`Artis open backend listening at ${server.url}`);
let stopping = false;
const stop = (): void => {
  if (!stopping) {
    stopping = true;
    void server.close().finally(() => process.exit(0));
  }
};

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
