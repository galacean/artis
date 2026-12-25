import { CONNECT_PROTOCOL_VERSION, parseConnectServiceURL } from '@galacean/artis-app-protocol';
import type { ConnectSession } from '@galacean/artis-app-protocol';
import type { AppConnection } from '@galacean/artis-app-client';
import { appPath } from '../app-path';

export const CONNECT_CHANGED = 'artis:connect-status';
export const CONNECT_STORAGE_KEY = `artis.connect.v1:${appPath()}`;

export function isConnectSession(value: unknown): value is ConnectSession {
  if (!value || typeof value !== 'object') { return false; }
  const session = value as Partial<ConnectSession>;

  try {
    const service = parseConnectServiceURL(session.serviceURL ?? '');
    const base = new URL(session.baseURL ?? '');

    return session.protocolVersion === CONNECT_PROTOCOL_VERSION && base.origin === service.origin
      && /^\/_artis\/connect\/[A-Za-z0-9_-]{43}$/.test(base.pathname) && !base.search && !base.hash
      && typeof session.accessToken === 'string' && /^[A-Za-z0-9_-]{43}$/.test(session.accessToken)
      && typeof session.instanceId === 'string' && typeof session.namespace === 'string'
      && typeof session.expiresAt === 'number' && Number.isFinite(session.expiresAt);
  } catch { return false; }
}

export function readConnectSession(): ConnectSession | undefined {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(CONNECT_STORAGE_KEY) ?? localStorage.getItem(CONNECT_STORAGE_KEY) ?? 'null');

    return isConnectSession(value) ? value : undefined;
  } catch { return undefined; }
}

export function saveConnectSession(session: ConnectSession): void {
  for (const storage of [sessionStorage, localStorage]) {
    try { storage.setItem(CONNECT_STORAGE_KEY, JSON.stringify(session)); } catch { /* A blocked browser store still permits this tab's in-memory connection. */ }
  }
}

export function connectConnection(session: ConnectSession): AppConnection {
  const notify = (connected: boolean, expired = false): void => {
    window.dispatchEvent(new CustomEvent(CONNECT_CHANGED, { detail: { instanceId: session.instanceId, connected, expired } }));
  };

  return {
    baseURL: session.baseURL,
    namespace: session.namespace,
    getAccessToken: () => session.accessToken,
    credentials: 'omit',
    fetch: async (input, init) => {
      try {
        const response = await globalThis.fetch(input, init);

        if (response.status === 401) {
          const error = await response.clone().json().catch(() => ({})) as { code?: string };

          if (error.code?.startsWith('CONNECT_')) { notify(false, error.code === 'CONNECT_SESSION_EXPIRED'); }
        } else if (response.ok) { notify(true); }

        return response;
      } catch (error) {
        if (!init?.signal?.aborted && !(input instanceof Request && input.signal.aborted)) { notify(false); }
        throw error;
      }
    },
  };
}

export function savedConnectConnection(): AppConnection | undefined {
  const session = readConnectSession();

  return session ? connectConnection(session) : undefined;
}
