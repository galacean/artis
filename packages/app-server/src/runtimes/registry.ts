import type { AgentRuntimeAvailability, AgentRuntimeDescriptor, RuntimeModels } from '@galacean/artis-app-protocol';
import type { AgentRuntimeAdapter } from './types.js';

export type RuntimeStatus = AgentRuntimeDescriptor & AgentRuntimeAvailability
type Discovery = { value?: AgentRuntimeAvailability; expiresAt: number; pending?: Promise<AgentRuntimeAvailability>; models?: Promise<RuntimeModels> };

/** Manage adapters by their runtime identifiers and provide availability and model queries. */
export class RuntimeRegistry {
  private unavailableReason?: string;
  private readonly discoveries = new Map<string, Discovery>();

  constructor (
    private readonly runtimes: readonly AgentRuntimeAdapter[],
    private readonly discoveryTTL = 30_000,
    private readonly now: () => number = Date.now,
  ) {
    const ids = new Set(runtimes.map(runtime => runtime.descriptor.id));

    if (ids.size !== runtimes.length) { throw new Error('Duplicate runtime ID'); }
  }

  invalidate (runtimeId: string): void {
    this.discoveries.delete(runtimeId);
  }

  private probe (runtime: AgentRuntimeAdapter): Promise<AgentRuntimeAvailability> {
    const runtimeId = runtime.descriptor.id;
    const previous = this.discoveries.get(runtimeId);

    if (previous?.pending) { return previous.pending; }
    const entry: Discovery = { value: previous?.value, expiresAt: 0 };

    this.discoveries.set(runtimeId, entry);
    entry.pending = Promise.resolve().then(() => runtime.detect()).then(value => {
      if (value.runtimeId !== runtimeId) { throw new Error('Runtime identity mismatch'); }

      return value;
    }).catch((error: unknown) => ({
      runtimeId, available: false, reason: error instanceof Error ? error.message : 'Runtime discovery failed.',
    })).then(value => {
      entry.value = value;
      entry.expiresAt = this.now() + this.discoveryTTL;
      entry.pending = undefined;

      return value;
    });

    return entry.pending;
  }

  /** Query the specified runtime model, waiting for the current execution environment to complete the probe. */
  async models (runtimeId: string): Promise<RuntimeModels | undefined> {
    const runtime = this.get(runtimeId);

    if (!runtime || this.unavailableReason !== undefined) { return undefined; }
    const entry = this.discoveries.get(runtimeId);
    const current = entry?.value && !entry.pending && entry.expiresAt > this.now() ? entry.value : await this.probe(runtime);
    const ready = this.discoveries.get(runtimeId);

    if (!current.available || !ready || ready.value !== current) { return undefined; }
    if (!runtime.listModels) {
      const { models, modelsSource, reasoningOptions } = current;

      return { models, modelsSource, reasoningOptions };
    }
    ready.models ??= runtime.listModels().catch(error => {
      ready.models = undefined;
      throw error;
    });

    return ready.models;
  }

  setUnavailableReason (reason: string): void {
    this.unavailableReason = reason;
  }

  async detect (runtimeId: string): Promise<AgentRuntimeAvailability | undefined> {
    const runtime = this.get(runtimeId);

    if (!runtime) {
      return undefined;
    }
    if (this.unavailableReason !== undefined) {
      return { runtimeId, available: false, reason: this.unavailableReason };
    }

    // Only a live, in-flight probe may be shared with a launch.
    return this.probe(runtime);
  }

  /** Read the most recent probe result from each runtime immediately, without waiting for others to be ready. */
  snapshot(refresh = false): RuntimeStatus[] {
    return this.runtimes.map(runtime => {
      const runtimeId = runtime.descriptor.id;

      if (this.unavailableReason !== undefined) {
        return { ...runtime.descriptor, runtimeId, available: false, reason: this.unavailableReason };
      }
      const cached = this.discoveries.get(runtimeId);

      if (!cached || refresh || cached.expiresAt <= this.now()) {
        void this.probe(runtime);
      }
      const entry = this.discoveries.get(runtimeId)!;

      return {
        ...runtime.descriptor,
        ...(entry.value ?? { runtimeId, available: false }),
        ...(runtime.listModels ? { modelsOnDemand: true } : {}),
        ...(entry.pending ? { detecting: true } : {}),
      };
    });
  }

  async list (options: { background?: boolean; refresh?: boolean } = {}): Promise<RuntimeStatus[]> {
    const snapshot = this.snapshot(options.refresh);

    if (options.background === true) { return snapshot; }
    await Promise.all([...this.discoveries.values()].flatMap(entry => entry.pending ? [entry.pending] : []));

    return this.snapshot();
  }

  get (runtimeId: string): AgentRuntimeAdapter | undefined {
    return this.runtimes.find(runtime => runtime.descriptor.id === runtimeId);
  }
}
