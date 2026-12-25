import { AppTransport } from '@galacean/artis-app-client';
import type { AppConnection } from '@galacean/artis-app-client';
import { savedConnectConnection } from './connect-connection';

/** A host application may supply authentication without importing its backend SDK. */
declare global {
  interface Window { artisService?: AppConnection }
}

export function createAppTransport(): AppTransport {
  const injected = typeof window !== 'undefined' ? window.artisService ?? savedConnectConnection() : undefined;

  if (injected) { return new AppTransport(injected); }
  const dev = __ARTIS_DEV_CONNECTION__;
  const configured: unknown = import.meta.env.VITE_ARTIS_SERVER_URL;
  const baseURL = dev?.baseURL || (typeof configured === 'string' && configured.trim()) || globalThis.location.origin;
  const namespace = dev?.baseURL === baseURL && dev.namespace ? dev.namespace : undefined;

  return new AppTransport({ baseURL, namespace });
}
