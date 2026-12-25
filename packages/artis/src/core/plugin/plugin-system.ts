/**
 * The ArtisPlugin interface.
 * activate/deactivate receive the host instance; use a generic to avoid circular dependencies.
 */
export type ArtisPlugin<Host = unknown> = {
  /** Unique identifier. */
  id: string;
  /** Name. */
  name: string;
  /** Version number. */
  version: string;
  /** Describe the text. */
  description?: string;
  /** List of plugin IDs. */
  dependencies?: string[];
  /**
   * Accept the host and enable plugin capabilities.
   * @param host The host instance required by the plugin.
   */
  activate (host: Host): void | Promise<void>;
  /** Release the host reference held by the plugin and the runtime resources. */
  deactivate (): void | Promise<void>;
}

/** Manage the registration, activation, and release of Artis plugins. */
export class PluginSystem<Host = unknown> {
  private plugins = new Map<string, ArtisPlugin<Host>>();
  private activePlugins = new Set<string>();
  private activationOrder: string[] = [];
  private hosts = new Map<string, Host>();
  private disposed = false;
  private disposing = false;
  private disposalPromise?: Promise<void>;
  /** dispose awaits these transactions so they cannot leave partially activated plugins behind. */
  private readonly pendingActivations = new Set<Promise<void>>();

  /**
   * Register the plugin.
   *
   * @param plugin The plugin object.
   * Boundary: an inactive plugin with the same id replaces its old registration; active plugins require replacePlugin.
   */
  registerPlugin (plugin: ArtisPlugin<Host>): void {
    this.assertAvailable();
    if (this.activePlugins.has(plugin.id)) {
      throw new Error(`Plugin '${plugin.id}' is active. Use replacePlugin() for an active replacement.`);
    }
    this.plugins.set(plugin.id, plugin);
  }

  /**
   * Replace the plugin with the same ID during a transaction; restore the old plugin upon candidate activation failure.
   * @param plugin Candidate plugin
   * @returns Replace the completed Promise
   */
  async replacePlugin (plugin: ArtisPlugin<Host>): Promise<void> {
    this.assertAvailable();
    const previous = this.plugins.get(plugin.id);

    if (!previous) {
      this.plugins.set(plugin.id, plugin);

      return;
    }
    if (!this.activePlugins.has(plugin.id)) {
      this.plugins.set(plugin.id, plugin);

      return;
    }

    const host = this.hosts.get(plugin.id)!;
    const activationIndex = this.activationOrder.indexOf(plugin.id);

    await this.deactivateOne(plugin.id);
    this.plugins.set(plugin.id, plugin);

    try {
      await this.activatePlugin(plugin.id, host);
      this.restoreActivationPosition(plugin.id, activationIndex);
    } catch (error) {
      this.plugins.set(plugin.id, previous);
      const restoreErrors: unknown[] = [];

      try {
        await this.activatePlugin(plugin.id, host);
        this.restoreActivationPosition(plugin.id, activationIndex);
      } catch (restoreError) {
        restoreErrors.push(restoreError);
      }
      if (restoreErrors.length > 0) {
        throw new AggregateError(
          [error, ...restoreErrors],
          `Plugin '${plugin.id}' replacement failed and the previous plugin could not be restored.`,
          { cause: error },
        );
      }
      throw error;
    }
  }

  /**
   * Unregister the plugin.
   *
   * @param pluginId "plugin ID"
   * Boundary: If this plugin is activated, it will first call its `deactivate` method before removing itself.
   * @returns Promise that completes upon logout.
   */
  async unregisterPlugin (pluginId: string): Promise<void> {
    this.assertAvailable();
    if (!this.plugins.has(pluginId)) {
      return;
    }
    const consumers = [...this.plugins.values()]
      .filter(plugin => plugin.id !== pluginId && plugin.dependencies?.includes(pluginId) === true)
      .map(plugin => plugin.id);

    if (consumers.length > 0) {
      throw new Error(`Plugin '${pluginId}' is required by plugin(s): ${consumers.join(', ')}.`);
    }
    await this.deactivatePlugin(pluginId);
    this.plugins.delete(pluginId);
  }

  /**
   * Activate the plugin and call the `activate` method on it, adding it to the list of activated plugins.
   *
   * @param pluginId "plugin ID"
   * @param host Pass the host instance to the plugin during activation.
   * @returns Promise that is activated and completed.
   * Boundary: throw if the plugin is absent; an activate exception must not mark it active.
   */
  async activatePlugin (pluginId: string, host: Host): Promise<void> {
    this.assertAvailable();
    const activation = this.runActivation(pluginId, host);

    this.pendingActivations.add(activation);
    try {
      await activation;
    } finally {
      this.pendingActivations.delete(activation);
    }
  }

  /**
   * Execute an activatable plugin activation transaction that is roll-able.
   * @param pluginId "plugin ID"
   * @param host Host plugin
   */
  private async runActivation (pluginId: string, host: Host): Promise<void> {
    const activated: string[] = [];

    try {
      await this.activateWithDependencies(pluginId, host, [], activated);
    } catch (error) {
      const rollbackErrors: unknown[] = [];

      for (const activatedId of activated.reverse()) {
        try {
          await this.deactivateOne(activatedId);
        } catch (rollbackError) {
          rollbackErrors.push(rollbackError);
        }
      }
      if (rollbackErrors.length > 0) {
        throw new AggregateError(
          [error, ...rollbackErrors],
          'Plugin activation failed and rollback was incomplete.',
          { cause: error },
        );
      }
      throw error;
    }
  }

  /**
   * Disable plugin, call plugin's deactivate method, and remove it from the activated plugins collection.
   *
   * @param pluginId "plugin ID"
   * @returns Disable a completed Promise
   * Return early if the plugin does not exist or is not activated.
   */
  async deactivatePlugin (pluginId: string): Promise<void> {
    this.assertAvailable();
    if (!this.activePlugins.has(pluginId)) {
      return;
    }

    const affected = new Set([pluginId]);
    let changed = true;

    while (changed) {
      changed = false;
      for (const activeId of this.activationOrder) {
        const dependencies = this.plugins.get(activeId)?.dependencies ?? [];

        if (!affected.has(activeId) && dependencies.some(id => affected.has(id))) {
          affected.add(activeId);
          changed = true;
        }
      }
    }
    const deactivationOrder = this.activationOrder
      .filter(id => affected.has(id))
      .reverse();

    for (const id of deactivationOrder) {
      await this.deactivateOne(id);
    }
  }

  /**
   * Get plugin by ID.
   *
   * @param pluginId "plugin ID"
   * @returns The plugin object; undefined is returned if not registered.
   */
  getPlugin (pluginId: string): ArtisPlugin<Host> | undefined {
    return this.plugins.get(pluginId);
  }

  /**
   * Get the activated plugin by ID.
   *
   * @param pluginId "plugin ID"
   * @returns Returns `undefined` for plugins that are not registered, not activated, or activated unsuccessfully.
   */
  getActivePlugin (pluginId: string): ArtisPlugin<Host> | undefined {
    return this.activePlugins.has(pluginId)
      ? this.plugins.get(pluginId)
      : undefined;
  }

  /**
   * Get all registered plugins, including those that are not activated.
   *
   * @returns All registered plugin arrays
   */
  getAllPlugins (): ArtisPlugin<Host>[] {
    return [...this.plugins.values()];
  }

  /**
   * Get the list of currently activated plugins.
   *
   * @returns Array of activated plugins
   */
  getActivePlugins (): ArtisPlugin<Host>[] {
    return this.activationOrder
      .map(id => this.plugins.get(id)!)
      .filter(Boolean);
  }

  /**
   * Destroy the plugin system.
   *
   * Boundary: Stop all activated plugins in sequence, then clear the registry.
   */
  async dispose (): Promise<void> {
    if (this.disposed) {
      return;
    }
    if (this.disposalPromise) {
      return this.disposalPromise;
    }
    this.disposing = true;
    this.disposalPromise = this.performDispose();

    return this.disposalPromise;
  }

  /** Wait for the transaction to be activated in reverse order, then stop best-effort and clear internal ownership without condition. */
  private async performDispose (): Promise<void> {
    const errors: unknown[] = [];

    await Promise.allSettled([...this.pendingActivations]);
    for (const pluginId of [...this.activationOrder].reverse()) {
      try {
        await this.deactivateOne(pluginId);
      } catch (error) {
        errors.push(error);
      }
    }
    this.plugins.clear();
    this.activePlugins.clear();
    this.hosts.clear();
    this.activationOrder = [];
    this.disposed = true;
    this.disposing = false;
    if (errors.length > 0) {
      if (errors.length === 1) {
        throw errors[0];
      }
      throw new AggregateError(errors, 'Multiple plugins failed to deactivate during disposal.');
    }
  }

  /**
   * Recursive activation of dependencies and target plugins.
   * @param pluginId The current plugin ID
   * @param host Activate the host
   * @param path Current dependency path
   * @param activated This call activates a new plugin.
   */
  private async activateWithDependencies (
    pluginId: string,
    host: Host,
    path: string[],
    activated: string[],
  ): Promise<void> {
    if (this.activePlugins.has(pluginId)) {
      return;
    }
    const cycleIndex = path.indexOf(pluginId);

    if (cycleIndex >= 0) {
      const cycle = [...path.slice(cycleIndex), pluginId].join(' -> ');

      throw new Error(`Circular plugin dependency: ${cycle}`);
    }
    const plugin = this.plugins.get(pluginId);

    if (!plugin) {
      throw new Error(`Plugin '${pluginId}' not found.`);
    }

    const nextPath = [...path, pluginId];

    for (const dependencyId of plugin.dependencies ?? []) {
      await this.activateWithDependencies(dependencyId, host, nextPath, activated);
    }

    try {
      await plugin.activate(host);
      this.assertAvailable();
    } catch (error) {
      try {
        await plugin.deactivate();
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          `Plugin '${pluginId}' activation failed and candidate cleanup was incomplete.`,
          { cause: cleanupError },
        );
      }
      throw error;
    }
    this.activePlugins.add(pluginId);
    this.hosts.set(pluginId, host);
    this.activationOrder.push(pluginId);
    activated.push(pluginId);
  }

  /**
   * Deactivate one plugin; commit internal state only after external deactivation succeeds.
   * @param pluginId "plugin ID"
   */
  private async deactivateOne (pluginId: string): Promise<void> {
    if (!this.activePlugins.has(pluginId)) {
      return;
    }
    const plugin = this.plugins.get(pluginId);

    if (!plugin) {
      throw new Error(`Active plugin '${pluginId}' is missing from the registry.`);
    }
    await plugin.deactivate();
    this.activePlugins.delete(pluginId);
    this.hosts.delete(pluginId);
    this.activationOrder = this.activationOrder.filter(id => id !== pluginId);
  }

  /**
   * Put the replaced plugin back into its original activation order with the same ID.
   * @param pluginId "plugin ID"
   * @param index Original order position
   */
  private restoreActivationPosition (pluginId: string, index: number): void {
    this.activationOrder = this.activationOrder.filter(id => id !== pluginId);
    this.activationOrder.splice(Math.max(0, index), 0, pluginId);
  }

  /** Ensure a disposed plugin system cannot activate again. */
  private assertAvailable (): void {
    if (this.disposed || this.disposing) {
      throw new Error('PluginSystem is disposing or has been disposed.');
    }
  }
}
