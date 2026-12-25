/** This machine's IPv4 loopback address. */
export const LOOPBACK = '127.0.0.1';
/** The path to the MCP endpoint relative to the service root address. */
export const MCP_PATH = '/v1/mcp';
/** Health check path relative to the service root address. */
export const HEALTH_PATH = '/health';

/** Verify the port number; if not specified, use the default value. Only accept zero when a temporary port is allowed. */
export function servicePort(value: string | undefined, fallback: number, name: string, { allowEphemeral = fallback === 0 } = {}): number {
  if (value === undefined) { return fallback; }
  const port = Number(value);

  if (!/^\d+$/.test(value) || port < (allowEphemeral ? 0 : 1) || port > 65535) {
    throw new Error(`Invalid ${name}: ${value}`);
  }

  return port;
}

/** Generate HTTP source based on host and port, automatically handling IPv6 addresses. */
export function httpOrigin(host: string, port: number): string {
  if (!host || /[/\\@?#\s]/.test(host)) { throw new Error('Invalid service host.'); }
  const hostname = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;

  return new URL(`http://${hostname}:${port}`).origin;
}

/** Return the localhost and IPv4 loopback source corresponding to the specified port. */
export function localWebOrigins(port: number): string[] {
  return [httpOrigin(LOOPBACK, port), httpOrigin('localhost', port)];
}

/** Normalize the HTTP or HTTPS service address, remove the trailing slash, and reject credentials, query parameters, and fragment identifiers. */
export function serviceBaseURL(value: string, relativeTo?: string): string {
  const url = new URL(value, relativeTo);

  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Invalid Artis service URL.');
  }

  return url.href.replace(/\/+$/, '');
}

/** Concatenate the service request address while preserving the reverse proxy path prefix. Throw an exception if the request exceeds the service scope. */
export function serviceURL(base: string, path: string): string {
  const root = serviceBaseURL(base);
  const absolute = /^https?:\/\//i.test(path);

  if (!absolute && (!path.startsWith('/') || path.startsWith('//') || path.includes('\\'))) {
    throw new Error('Invalid service request path.');
  }
  const url = new URL(absolute ? path : root + path);

  if (url.href !== root && !url.href.startsWith(root + '/')) {
    throw new Error('Request escapes or is outside this service connection.');
  }

  return url.href;
}

/** Generate the host MCP endpoint address while preserving the service path prefix. */
export function hostMCPURL(base: string): string {
  return serviceURL(base, MCP_PATH);
}
