import { serviceURL } from './service-address';

/** The protocol version used to pair the browser with the Connect command-line tool is independent of the project interface's evolution. */
export const CONNECT_PROTOCOL_VERSION = 1 as const;
/** The protocol version key used in the URL fragment for pairing invitations. */
export const CONNECT_FRAGMENT_KEY = 'artis-connect';

/** Construct the Connect request address based on the local service address and pairing action. */
export function connectURL(base: string, action: 'session' | 'info' | 'pair' | 'tickets' | 'runtimes' | 'disconnect'): string {
  return serviceURL(parseConnectServiceURL(base).href, '/v1/connect/' + action);
}

/** Extracted service address, ticket, and protocol version from the paired invitation. */
export type ConnectLaunch = {
  protocolVersion: number;
  serviceURL: string;
  ticket: string;
};

/** After a successful pairing, the connection established includes the service address, access token, and expiration time. */
export type ConnectSession = {
  protocolVersion: number;
  instanceId: string;
  namespace: string;
  serviceURL: string;
  baseURL: string;
  accessToken: string;
  expiresAt: number;
};

/** The information used to identify the local service instance, the source of the application, and the protocol version prior to pairing. */
export type ConnectInfo = {
  protocolVersion: number;
  instanceId: string;
  namespace: string;
  appOrigin: string;
  version: string;
};

/** Check if the URL host name is either `localhost` or the loopback address. */
export function isLoopbackHostname(host: string): boolean {
  return host === 'localhost' || host === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(host);
}

/** Verify the local loopback service root address, deny credentials, additional paths, query parameters, and fragment. */
export function parseConnectServiceURL(value: string): URL {
  const url = new URL(value);

  if (!['http:', 'https:'].includes(url.protocol) || !isLoopbackHostname(url.hostname)
    || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Connect requires a loopback service URL.');
  }

  return url;
}

/** Validate the application URL: allow only HTTPS or loopback HTTP, without credentials or URL fragments. */
export function parseConnectAppURL(value: string): URL {
  const url = new URL(value);

  if (!(url.protocol === 'https:' || url.protocol === 'http:' && isLoopbackHostname(url.hostname))
    || url.username || url.password || url.hash) {
    throw new Error('The App URL must use HTTPS or loopback HTTP and have no credentials or fragment.');
  }

  return url;
}

/** Write the pairing ticket, service address, and protocol version into the application URL fragment. */
export function createConnectLaunchURL(appURL: string, launch: ConnectLaunch): string {
  const url = parseConnectAppURL(appURL);

  parseConnectServiceURL(launch.serviceURL);
  url.hash = new URLSearchParams({
    [CONNECT_FRAGMENT_KEY]: String(launch.protocolVersion),
    service: launch.serviceURL,
    ticket: launch.ticket,
  }).toString();

  return url.href;
}

/** Retrieve paired invitation from URL fragment. Return undefined when no pairing identifier is present. Throw an exception when the invitation is invalid. */
export function parseConnectLaunch(fragment: string): ConnectLaunch | undefined {
  const params = new URLSearchParams(fragment.replace(/^#/, ''));

  if (!params.has(CONNECT_FRAGMENT_KEY)) { return undefined; }
  const serviceURL = parseConnectServiceURL(params.get('service') ?? '').href.replace(/\/$/, '');
  const ticket = params.get('ticket') ?? '';
  const protocolVersion = Number(params.get(CONNECT_FRAGMENT_KEY));

  if (!/^[A-Za-z0-9_-]{32,128}$/.test(ticket) || !Number.isInteger(protocolVersion)) {
    throw new Error('Invalid connect invitation.');
  }

  return { protocolVersion, serviceURL, ticket };
}
