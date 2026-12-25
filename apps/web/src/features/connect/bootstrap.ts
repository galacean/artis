import {
  connectURL,
  CONNECT_FRAGMENT_KEY,
  CONNECT_PROTOCOL_VERSION,
  parseConnectLaunch,
  isLoopbackHostname,
} from '@galacean/artis-app-protocol';
import type { ConnectLaunch, ConnectSession, ConnectInfo } from '@galacean/artis-app-protocol';
import { connectConnection, isConnectSession, readConnectSession, saveConnectSession } from '../../shared/api/connect-connection';

export type ConnectBootstrap = {
  automatic: boolean;
  setup?: boolean;
  session?: ConnectSession;
  connect(): Promise<ConnectSession>;
};

/** A second invitation may arrive as same-document fragment navigation. */
export function watchConnectInvitations(): () => void {
  const changed = (): void => {
    if (new URLSearchParams(location.hash.slice(1)).has(CONNECT_FRAGMENT_KEY)) { location.reload(); }
  };

  window.addEventListener('hashchange', changed);

  return () => window.removeEventListener('hashchange', changed);
}

async function json<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { ...init, credentials: 'omit', signal: AbortSignal.timeout(15000) });
  const body = await response.json() as T & { code?: string; message?: string };

  if (!response.ok) { throw new Error(body.code ?? body.message ?? 'CONNECT_FAILED'); }

  return body;
}

/** Consume invitations before rendering App or importing service-bound clients. */
export function prepareConnectBootstrap(): ConnectBootstrap | undefined {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const hasLaunch = params.has(CONNECT_FRAGMENT_KEY);
  let launch: ConnectLaunch | undefined;
  let failure: unknown;

  if (hasLaunch) {
    try { launch = parseConnectLaunch(window.location.hash); } catch (error) { failure = error; } finally { history.replaceState(history.state, '', window.location.pathname + window.location.search); }
  }
  const session = readConnectSession();

  if (!hasLaunch && window.artisService) { return undefined; }
  if (!hasLaunch && !session) {
    return import.meta.env.VITE_ARTIS_CONNECT_REQUIRED === 'true'
      ? { automatic: false, setup: true, connect: () => Promise.reject(new Error('CONNECT_INVITATION_REQUIRED')) }
      : undefined;
  }
  let pending: Promise<ConnectSession> | undefined;
  const bootstrap: ConnectBootstrap = {
    automatic: !hasLaunch || isLoopbackHostname(window.location.hostname),
    session: hasLaunch ? undefined : session,
    connect: () => {
      pending ??= (async () => {
        if (failure) { throw new Error('CONNECT_INVITATION_INVALID'); }
        if (launch && launch.protocolVersion !== CONNECT_PROTOCOL_VERSION) { throw new Error('CONNECT_VERSION_MISMATCH'); }
        let connected: ConnectSession;

        if (launch) {
          const info = await json<ConnectInfo>(connectURL(launch.serviceURL, 'info'));

          if (info.protocolVersion !== CONNECT_PROTOCOL_VERSION) { throw new Error('CONNECT_VERSION_MISMATCH'); }
          if (info.appOrigin !== window.location.origin) { throw new Error('CONNECT_ORIGIN_DENIED'); }
          connected = await json<ConnectSession>(connectURL(launch.serviceURL, 'pair'), {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ protocolVersion: CONNECT_PROTOCOL_VERSION, ticket: launch.ticket }),
          });
          if (!isConnectSession(connected)) { throw new Error('CONNECT_VERSION_MISMATCH'); }
        } else {
          const saved = bootstrap.session;

          if (!saved || saved.expiresAt <= Date.now()) { throw new Error('CONNECT_SESSION_EXPIRED'); }
          const info = await json<ConnectInfo>(connectURL(saved.serviceURL, 'session'), { headers: { authorization: `Bearer ${saved.accessToken}` } });

          if (info.protocolVersion !== CONNECT_PROTOCOL_VERSION || info.instanceId !== saved.instanceId) { throw new Error('CONNECT_SESSION_EXPIRED'); }
          connected = saved;
        }
        window.artisService = connectConnection(connected);
        saveConnectSession(connected);
        bootstrap.session = connected;
        launch = undefined;

        return connected;
      })().finally(() => { pending = undefined; });

      return pending;
    },
  };

  return bootstrap;
}
