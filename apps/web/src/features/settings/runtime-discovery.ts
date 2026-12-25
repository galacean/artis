import type { ProviderProfileListResponse, RuntimeListResponse, RuntimeModels } from '@galacean/artis-app-protocol';
import type { AppClient } from '../../shared/api/app-client';
import { rememberRuntimeIdentity } from './runtime-identity';

type DiscoveryState = {
  daemonOnline: boolean;
  profilesReady: boolean;
  providerProfiles: ProviderProfileListResponse['profiles'];
  runtimes: RuntimeListResponse['runtimes'];
};
const FRESH_FOR_MS = 30_000;

/** One discovery per service connection, retained when Home and Workspace exchange mounts. */
export class RuntimeDiscovery {
  private state: DiscoveryState = { daemonOnline: false, profilesReady: false, providerProfiles: [], runtimes: [] };
  private readonly listeners = new Set<() => void>();
  private pending?: Promise<void>;
  private readonly catalogs = new Map<string, { version?: string; pending: Promise<void>; value?: RuntimeModels }>();
  private checkedAt = 0;

  constructor(private readonly client: AppClient) {}

  readonly snapshot = (): DiscoveryState => this.state;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);

    return () => { this.listeners.delete(listener); };
  };

  private publish(patch: Partial<DiscoveryState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach(listener => listener());
  }

  loadModels(runtimeId: string): Promise<void> {
    const runtime = this.state.runtimes.find(item => item.runtimeId === runtimeId);

    if (!runtime?.modelsOnDemand || !runtime.available || runtime.detecting) { return Promise.resolve(); }
    const existing = this.catalogs.get(runtimeId);

    if (existing && existing.version === runtime.version) { return existing.pending; }
    const entry = { version: runtime.version, pending: Promise.resolve(), value: undefined as RuntimeModels | undefined };

    this.catalogs.set(runtimeId, entry);
    entry.pending = this.client.getRuntimeModels(runtimeId, AbortSignal.timeout(10_000)).then(catalog => {
      if (this.catalogs.get(runtimeId) !== entry) { return; }
      entry.value = catalog;
      this.publish({ runtimes: this.state.runtimes.map(item => item.runtimeId === runtimeId ? { ...item, ...catalog } : item) });
    }).catch(() => {
      if (this.catalogs.get(runtimeId) === entry) { this.catalogs.delete(runtimeId); }
    });

    return entry.pending;
  }

  refresh(force = false): Promise<void> {
    if (this.pending) { return this.pending; }
    if (!force && this.checkedAt > 0 && Date.now() - this.checkedAt < FRESH_FOR_MS) { return Promise.resolve(); }
    const check = async (): Promise<void> => {
      const health = this.client.getHealth(AbortSignal.timeout(10_000)).then(() => {
        this.publish({ daemonOnline: true });
      }).catch(() => { this.publish({ daemonOnline: false }); });
      const profiles = this.client.getProviderProfiles(AbortSignal.timeout(10_000)).then(response => {
        this.publish({ providerProfiles: response.profiles, profilesReady: true });
      }).catch(() => { /* A profile failure must not hide an otherwise available local Agent. */ });
      const runtimes = async (): Promise<void> => {
        const deadline = Date.now() + 30_000;
        let first = true;

        do {
          const response = await this.client.getRuntimes(AbortSignal.timeout(10_000), { background: true, refresh: force && first });

          if (first) { this.catalogs.clear(); }
          const next = response.runtimes.map(runtime => {
            if (first && this.client.transport?.namespace) { rememberRuntimeIdentity(this.client.transport.namespace, runtime); }
            const catalog = this.catalogs.get(runtime.runtimeId);

            if (!runtime.available || runtime.detecting || runtime.version !== catalog?.version) {
              this.catalogs.delete(runtime.runtimeId);

              return runtime;
            }

            return catalog?.value ? { ...runtime, ...catalog.value } : runtime;
          });

          this.publish({ runtimes: next });
          if (!response.runtimes.some(runtime => runtime.detecting)) { return; }
          first = false;
          await new Promise(resolve => setTimeout(resolve, 200));
        } while (Date.now() < deadline);
      };

      await Promise.all([health, profiles, runtimes().catch(() => { /* Retry through the existing manual refresh control. */ })]);
      if (this.state.daemonOnline && this.state.profilesReady && !this.state.runtimes.some(runtime => runtime.detecting) && this.state.runtimes.length > 0) {
        this.checkedAt = Date.now();
      }
    };

    this.pending = check().finally(() => { this.pending = undefined; });

    return this.pending;
  }
}

const connections = new Map<string, RuntimeDiscovery>();

export function runtimeDiscoveryFor(client: AppClient): RuntimeDiscovery {
  const key = JSON.stringify([client.transport.namespace, client.baseUrl]);
  let discovery = connections.get(key);

  if (!discovery) { discovery = new RuntimeDiscovery(client); connections.set(key, discovery); }

  return discovery;
}
