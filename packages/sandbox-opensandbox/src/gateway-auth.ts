import type { ConnectionConfig } from '@alibaba-group/opensandbox';

/** A management key is only valid on this server's explicit sandbox proxy route. */
export function gatewayHeaders(
  connection: Pick<ConnectionConfig, 'getBaseUrl' | 'apiKey' | 'useServerProxy'>,
  endpoint: string,
  sandboxId: string,
  port: number,
  headers: Record<string, string> = {},
): Record<string, string> {
  if (!connection.useServerProxy || !connection.apiKey) {
    return headers;
  }
  const server = new URL(`${connection.getBaseUrl().replace(/\/$/, '')}/`);
  const target = new URL(endpoint);
  const expected = `${server.pathname}sandboxes/${encodeURIComponent(sandboxId)}/proxy/${port}`;

  if (target.origin !== server.origin || target.pathname.replace(/\/$/, '') !== expected || target.username || target.password) {
    throw new Error('OpenSandbox returned an unexpected authenticated proxy endpoint.');
  }

  return { ...headers, 'OPEN-SANDBOX-API-KEY': connection.apiKey };
}
