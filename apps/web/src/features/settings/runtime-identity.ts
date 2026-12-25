import type { AgentRuntimeDescriptor } from '@galacean/artis-app-protocol';
import { createAppTransport } from '../../shared/api/service-connection';

type Identity = Pick<AgentRuntimeDescriptor, 'kind' | 'displayName' | 'icon'>;

function key (namespace: string, runtimeId: string): string {
  return JSON.stringify(['artis-runtime-identity', namespace, runtimeId]);
}

// Keep history recognisable on reload, without caching availability or provider settings.
export function rememberRuntimeIdentity (namespace: string, { id, kind, displayName, icon }: AgentRuntimeDescriptor): void {
  try {
    globalThis.sessionStorage?.setItem(key(namespace, id), JSON.stringify({ kind, displayName, icon }));
  } catch { /* Storage is optional. */ }
}

export function lastRuntimeIdentity (runtimeId: string): Identity | undefined {
  try {
    const value = globalThis.sessionStorage?.getItem(key(createAppTransport().namespace, runtimeId));
    const identity = value && JSON.parse(value);

    return typeof identity?.displayName === 'string' ? identity : undefined;
  } catch { return undefined; }
}
