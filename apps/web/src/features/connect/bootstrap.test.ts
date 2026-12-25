// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONNECT_PROTOCOL_VERSION, createConnectLaunchURL } from '@galacean/artis-app-protocol';
import type { ConnectSession } from '@galacean/artis-app-protocol';
import { prepareConnectBootstrap } from './bootstrap';
import { CONNECT_STORAGE_KEY, readConnectSession } from '../../shared/api/connect-connection';
import { createAppTransport } from '../../shared/api/service-connection';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); delete window.artisService; sessionStorage.clear(); localStorage.removeItem(CONNECT_STORAGE_KEY); history.replaceState(null, '', '/'); });
const session: ConnectSession = {
  protocolVersion: CONNECT_PROTOCOL_VERSION, instanceId: 'instance', namespace: 'local-persistent',
  serviceURL: 'http://127.0.0.1:4001', baseURL: `http://127.0.0.1:4001/_artis/connect/${'r'.repeat(43)}`,
  accessToken: 's'.repeat(43), expiresAt: Date.now() + 60_000,
};

describe('App connection bootstrap', () => {
  it('requires an invitation on static Pages before loading service clients', () => {
    vi.stubEnv('VITE_ARTIS_CONNECT_REQUIRED', 'true');
    const fetch = vi.fn();

    vi.stubGlobal('fetch', fetch);
    expect(prepareConnectBootstrap()).toMatchObject({ automatic: false, setup: true });
    expect(fetch).not.toHaveBeenCalled();
    vi.stubEnv('VITE_ARTIS_CONNECT_REQUIRED', undefined);
    expect(prepareConnectBootstrap()).toBeUndefined();
  });

  it('consumes the URL fragment, pairs once, and installs the stable connection before App clients load', async () => {
    history.replaceState(null, '', createConnectLaunchURL(location.href, { protocolVersion: 1, serviceURL: session.serviceURL, ticket: 't'.repeat(43) }));
    const fetch = vi.fn(async (url: string) => Response.json(url.endsWith('/info') ? {
      protocolVersion: 1, instanceId: 'instance', namespace: session.namespace, appOrigin: location.origin,
    } : session));

    vi.stubGlobal('fetch', fetch);
    const bootstrap = prepareConnectBootstrap()!;

    expect(location.hash).toBe('');
    expect(window.artisService).toBeUndefined();
    await Promise.all([bootstrap.connect(), bootstrap.connect()]);
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/pair'))).toHaveLength(1);
    expect(createAppTransport().namespace).toBe(session.namespace);
    expect(createAppTransport().baseURL).toBe(session.baseURL);
    expect(readConnectSession()?.accessToken).toBe(session.accessToken);
    expect(location.href).not.toContain(session.accessToken);
    expect(location.href).not.toContain('ticket');
  });

  it('rejects incompatible invitations without starting any API request', async () => {
    history.replaceState(null, '', createConnectLaunchURL(location.href, { protocolVersion: 99, serviceURL: session.serviceURL, ticket: 't'.repeat(43) }));
    const fetch = vi.fn();

    vi.stubGlobal('fetch', fetch);
    await expect(prepareConnectBootstrap()!.connect()).rejects.toThrow('CONNECT_VERSION_MISMATCH');
    expect(fetch).not.toHaveBeenCalled();
    expect(location.hash).toBe('');
  });

  it('validates stored sessions on reload and rechecks when retrying after pairing', async () => {
    sessionStorage.setItem(CONNECT_STORAGE_KEY, JSON.stringify(session));
    const fetch = vi.fn(async () => Response.json({ protocolVersion: 1, instanceId: session.instanceId }));

    vi.stubGlobal('fetch', fetch);
    const bootstrap = prepareConnectBootstrap()!;

    await bootstrap.connect();
    expect(fetch).toHaveBeenCalledOnce();
    await bootstrap.connect();
    expect(fetch).toHaveBeenCalledTimes(2);
    fetch.mockResolvedValueOnce(Response.json({ code: 'CONNECT_SESSION_EXPIRED' }, { status: 401 }));
    await expect(bootstrap.connect()).rejects.toThrow('CONNECT_SESSION_EXPIRED');
  });
});
