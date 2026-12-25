import { createHash } from 'node:crypto';
import { Router } from 'express';
import { validatePlugins } from '@galacean/artis-app-protocol';
import type { CreateRunRequest, PluginManifest, PluginCatalog, RunTask } from '@galacean/artis-app-protocol';
import { PluginSettingsStore } from './storage/plugin-settings.js';
import { createPluginSettingsRouter } from './plugin-settings-routes.js';
import { userPlugin, validatePackage } from './extension-packages.js';
import { hashSkillSnapshotFiles } from './skills/built-in-skills.js';
import type { PublishedViews } from './published-views.js';
import type { AgentDatabase } from './storage/database.js';
import type { WorkspaceProjectHost } from './workspaces/project-host.js';
import type { MediaService } from './media/media-service.js';
import type { CreativeSessionService, CreativeContinuationJob, CreativeExecutionContext } from './creative/creative-session-service.js';
import type { RunService } from './runs/run-service.js';
import type { BuiltInSkillCatalog } from './skills/built-in-skills.js';
import type { HostToolRegistry, HostToolDefinition } from './runtimes/host-tool-registry.js';
import { HTTPError } from './http/errors.js';

/** Host provides the task, storage, and tooling capabilities that are available during plugin initialization. */
export interface PluginServices {
  database: AgentDatabase;
  views: PublishedViews;
  workspaces: WorkspaceProjectHost;
  media: MediaService;
  creative: CreativeSessionService;
  runs: RunService;
}
type FinishReason = 'completed' | 'failed' | 'canceled' | 'suspended';
/** The extension capabilities provided by the service plugin after initialization and the lifecycle interface. */
export interface PluginInstance {
  /** Only import the built-in examples without creating a session or starting a task. */
  importView?(input: {
    projectId: string; type: string; id: string; title: string;
    files: { name: string; content: string }[];
  }): Promise<{ cardType: string; extension: Record<string, unknown> }>;
  configOptions?(projectId?: string): Promise<import('@galacean/artis-app-protocol').PluginOptions>;
  scenario?: import('./creative/creative-session-service.js').CreativeScenario;
  tools?: HostToolDefinition[];
  router?: Router;
  /** To provide a GET request needed to complete the preview of tasks that still use this instance. */
  previewRouter?: Router;
  skills?: BuiltInSkillCatalog;
  validate?(request: CreateRunRequest): void;
  prepareTask?(request: CreateRunRequest): { creativeExecution?: CreativeExecutionContext; hiddenInstruction?: string } | undefined;
  start?(request: CreateRunRequest, runId: string, signal: AbortSignal): Promise<{ context: unknown; terminal?: 'completed' | 'failed' }>;
  finish?(project: string, conversation: string, runId: string, reason: FinishReason): Promise<string | undefined>;
  cancelConversation?(project: string, conversation: string): Promise<void>;
  continuation?(job: CreativeContinuationJob): RunTask | undefined;
  context?(projectId: string): Promise<Record<string, unknown>>;
  dispose?(): void;
}
/** Register the extension interface of plugin capabilities at the service startup. */
export interface ServerPlugin {
  manifest: PluginManifest;
  /** Initialize the plugin using the host service, returning the activated instance and extension capabilities. */
  activate?(services: PluginServices & { config(projectId?: string): Readonly<import('@galacean/artis-app-protocol').PluginValues> }): Promise<PluginInstance> | PluginInstance;
}
type Entry = { manifest: PluginManifest; instance: PluginInstance; release: (() => void)[] };

function combineSkills(core: BuiltInSkillCatalog, entries: Entry[]): BuiltInSkillCatalog {
  const snapshotFiles = new Map(core.snapshotFiles);
  const skills = [...core.skills];
  const commands = [...core.commands];

  for (const { instance } of entries) {
    if (!instance.skills) { continue; }
    for (const [key, data] of instance.skills.snapshotFiles) {
      if (snapshotFiles.has(key)) { throw new Error('Duplicate Skill file ' + key); }
      snapshotFiles.set(key, data);
    }
    skills.push(...instance.skills.skills);
    commands.push(...instance.skills.commands);
  }

  return { contentHash: hashSkillSnapshotFiles(snapshotFiles), snapshotFiles, skills, commands };
}

/** Only the composition root supplies executable entries. A run holds its exact instances until finish. */
export class PluginHost {
  private readonly active = new Map<string, Entry>();
  private readonly leases = new Map<string, Entry[]>();
  private readonly installed = new Map<string, ServerPlugin>();
  private readonly retained = new Map<string, Entry>();
  private readonly limits = new Map<string, Set<string>>();
  private readonly held = new Set<Entry>();
  private revision = 0;
  private changes = Promise.resolve();
  private services!: PluginServices;
  private registry?: HostToolRegistry;
  private core!: BuiltInSkillCatalog;
  readonly router: Router = Router();
  settings!: PluginSettingsStore;

  async initialize(plugins: ServerPlugin[], services: PluginServices, registry: HostToolRegistry | undefined, core: BuiltInSkillCatalog) {
    this.services = services;
    this.settings = new PluginSettingsStore(services.database);
    this.router.use(createPluginSettingsRouter(this));
    this.registry = registry;
    this.core = core;
    const { db } = services.database;

    db.exec(`
      CREATE TABLE IF NOT EXISTS app_plugin_packages(id TEXT PRIMARY KEY,package TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS app_plugins(id TEXT PRIMARY KEY,enabled INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS app_plugin_runs(run_id TEXT PRIMARY KEY, snapshot TEXT NOT NULL);
    `);
    for (const plugin of plugins) {
      if (!this.installed.has(plugin.manifest.id)) { this.installed.set(plugin.manifest.id, plugin); }
    }
    for (const row of db.prepare('SELECT package FROM app_plugin_packages ORDER BY id').all() as { package: string }[]) {
      const entry = userPlugin(validatePackage(JSON.parse(row.package)));

      if (!this.installed.has(entry.manifest.id)) { this.installed.set(entry.manifest.id, entry); }
    }
    const pending = new Set([...this.installed.keys()].filter(id => !db.prepare('SELECT 1 FROM app_plugins WHERE id=? AND enabled=0').get(id)));

    while (pending.size) {
      const ready = [...pending].find(id => this.installed.get(id)!.manifest.dependsOn?.every(key => this.active.has(key)) ?? true);

      if (!ready) { break; }
      pending.delete(ready);
      try {
        validatePlugins([...this.catalog().enabled, this.installed.get(ready)!.manifest]);
        this.active.set(ready, await this.activate(ready));
      } catch (error) { console.error('Plugin activation failed', ready, error); }
    }
    this.router.use(services.views.router);
    this.router.get('/v1/plugins', (_req, res) => { res.json(this.catalog()); });
    this.router.get('/v1/plugins/:id/renderers/:hash', (req, res) => {
      const { id, hash } = req.params;
      const index = this.active.get(id)?.manifest.userPackage?.renderers.findIndex(entry => entry.hash === hash) ?? -1;

      if (index < 0) { throw new HTTPError(404, 'PLUGIN_UNKNOWN', 'Renderer is unavailable.'); }
      const row = db.prepare('SELECT package FROM app_plugin_packages WHERE id=?').get(id) as { package: string };
      const pkg = JSON.parse(row.package) as import('@galacean/artis-app-protocol').PluginPackage;

      res.setHeader('Cache-Control', 'no-store');
      res.json({ script: pkg.contributes.renderers[index].script });
    });
    // Files never register executable server code. Installation and activation are separate actions.
    this.router.post('/v1/plugins', async (req, res) => {
      let pkg;

      try { pkg = validatePackage(req.body); } catch { throw new HTTPError(400, 'INVALID_PLUGIN_PACKAGE', 'Invalid plugin package.'); }
      const plugin = userPlugin(pkg);
      const id = plugin.manifest.id;

      await this.changes;
      if (this.installed.has(id)) { throw new HTTPError(409, 'PLUGIN_DUPLICATE', 'Plugin already installed.'); }
      db.transaction(() => {
        db.prepare('INSERT INTO app_plugin_packages VALUES(?,?)').run(id, JSON.stringify(pkg));
        db.prepare('INSERT OR REPLACE INTO app_plugins VALUES(?,0)').run(id);
      })();
      this.installed.set(id, plugin);
      this.revision++;
      res.status(201).json(this.catalog());
    });
    this.router.delete('/v1/plugins/:id', async (req, res) => {
      const { id } = req.params;

      await this.changes;
      if (!this.installed.get(id)?.manifest.userPackage) { throw new HTTPError(404, 'PLUGIN_UNKNOWN', 'User plugin is not installed.'); }
      if (this.active.has(id) || this.retained.has(id)) { throw new HTTPError(409, 'PLUGIN_IN_USE', 'Disable the plugin and let active tasks finish first.'); }
      db.transaction(() => {
        db.prepare('DELETE FROM app_plugin_packages WHERE id=?').run(id);
        db.prepare('DELETE FROM app_plugins WHERE id=?').run(id);
      })();
      this.installed.delete(id);
      this.revision++;
      res.json(this.catalog());
    });
    this.router.put('/v1/plugins/:id', async (req, res) => {
      const { enabled, expectedFingerprint } = (req.body ?? {}) as { enabled?: unknown; expectedFingerprint?: string };

      if (typeof enabled !== 'boolean' || (expectedFingerprint !== undefined && (typeof expectedFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(expectedFingerprint)))) { throw new HTTPError(400, 'INVALID_PLUGIN_STATE', 'Expected enabled boolean.'); }
      await this.setEnabled(req.params.id, enabled, expectedFingerprint);
      res.json(this.catalog());
    });
    this.router.use((req, res, next) => {
      const routes = this.entries().flatMap(entry => entry.instance.router ?? []);

      if (req.method === 'GET') {
        for (const { instance } of this.retained.values()) {
          if (instance.previewRouter) { routes.push(instance.previewRouter); }
        }
      }
      const dispatch = (error?: unknown): void => {
        const route = routes.shift();

        if (error || !route) {
 next(error);

 return;
}
        route(req, res, dispatch);
      };

      dispatch();
    });
  }

  private async activate(id: string): Promise<Entry> {
    const plugin = this.installed.get(id)!;
    const manifest = plugin.manifest;

    const instance = await plugin.activate?.({
      ...this.services, config: projectId => this.settings.resolve(manifest, projectId),
    }) ?? {};
    const entry: Entry = { manifest, instance, release: [] };

    try {
      combineSkills(this.core, [...this.entries(), entry]);
      if (instance.scenario) { entry.release.push(this.services.creative.registerScenario(id, instance.scenario)); }
      const names = new Set(instance.tools?.map(tool => tool.name));

      if (names.size !== (instance.tools?.length ?? 0) || (manifest.tools ?? []).some(tool => !names.has(tool.name))) {
        throw new Error('Missing or duplicate plugin tool: ' + id);
      }
      if (JSON.stringify(manifest.skills ?? []) !== JSON.stringify(instance.skills?.skills.map(skill => skill.id) ?? [])) {
        throw new Error('Skill manifest mismatch: ' + id);
      }
      for (const tool of instance.tools ?? []) {
        const spec = manifest.tools?.find(item => item.name === tool.name);

        if (!spec || JSON.stringify(spec.scopes) !== JSON.stringify(tool.requiredScopes)) { throw new Error('Invalid tool grant: ' + tool.name); }
        const allowed = (runId: string) => this.entries(runId).includes(entry);

        if (this.registry) {
          entry.release.push(this.registry.register({
            ...tool, pluginId: id,
            isAvailable: context => allowed(context.runId) && tool.isAvailable(context),
            resolve: tool.resolve && (context => allowed(context.runId) ? tool.resolve!(context) : undefined),
          }));
        }
      }

      return entry;
    } catch (error) {
      this.release(entry);
      throw error;
    }
  }

  private release(entry: Entry) {
    for (const remove of entry.release.splice(0)) { remove(); }
    try { entry.instance.dispose?.(); } catch (error) { console.error('Plugin disposal failed', entry.manifest.id, error); }
  }

  private leased(entry: Entry) {
    return [...this.leases.values()].some(entries => entries.includes(entry));
  }

  setEnabled(id: string, enabled: boolean, expectedFingerprint?: string) {
    const change = this.changes.then(async () => {
      const plugin = this.installed.get(id);

      if (!plugin) { throw new HTTPError(404, 'PLUGIN_UNKNOWN', 'Plugin is not installed.'); }
      if (expectedFingerprint && plugin.manifest.userPackage?.fingerprint !== expectedFingerprint) {
        throw new HTTPError(409, 'PLUGIN_DUPLICATE', 'The installed package changed. Review it again.');
      }
      if (enabled === this.active.has(id)) { return; }
      if (!enabled && this.entries().some(entry => entry.manifest.dependsOn?.includes(id))) {
        throw new HTTPError(409, 'PLUGIN_IN_USE', 'Disable dependent plugins first.');
      }
      if (enabled) { validatePlugins([...this.catalog().enabled, plugin.manifest]); }
      // Keep the public catalog and SQLite unchanged while staging the next workspace files.
      const previous = this.entries();
      const retained = this.retained.get(id);
      const entry = enabled ? retained ?? await this.activate(id) : this.active.get(id)!;

      if (retained) { this.held.add(retained); }
      const next = enabled ? [...previous, entry] : previous.filter(item => item !== entry);
      const snapshot = (entries: Entry[]) => ({ plugins: entries.map(item => item.manifest), skills: combineSkills(this.core, entries) });

      try {
        const proposed = snapshot(next);

        await this.services.workspaces.switchPlugins(proposed, snapshot(previous), () => {
          this.services.database.db.prepare('INSERT OR REPLACE INTO app_plugins VALUES(?,?)').run(id, Number(enabled));
          if (enabled) {
            this.retained.delete(id);
            this.active.set(id, entry);
          } else {
            this.active.delete(id);
            if (this.leased(entry)) { this.retained.set(id, entry); } else { this.release(entry); }
          }
          this.revision++;
        });
      } catch (error) {
        if (enabled && !retained) { this.release(entry); }
        throw error;
      } finally {
        if (retained) {
          this.held.delete(retained);
          this.releaseIdle(retained);
        }
      }
    });

    this.changes = change.catch(() => undefined);

    return change;
  }

  private fingerprint(entries: Entry[]) {
    const skills = combineSkills(this.core, entries);
    const manifests = entries.map(entry => entry.manifest);

    return createHash('sha256').update(JSON.stringify([manifests, skills.contentHash])).digest('hex');
  }

  /** Never reattach a remote job to plugins installed or upgraded after its launch. */
  async restore(runId: string): Promise<boolean> {
    const row = this.services.database.db.prepare('SELECT snapshot FROM app_plugin_runs WHERE run_id=?').get(runId) as { snapshot: string } | undefined;

    // With no verified snapshot fail closed, including finish hooks.
    this.leases.set(runId, []);
    if (!row) { return false; }
    const pending: Entry[] = [];

    try {
      const { ids, fingerprint, scopes } = JSON.parse(row.snapshot) as { ids: string[]; fingerprint: string; scopes?: string[] };
      const entries: Entry[] = [];

      for (const id of ids) {
        if (!this.installed.has(id)) { return false; }
        let entry = this.active.get(id) ?? this.retained.get(id);

        if (!entry) {
          entry = await this.activate(id);
          pending.push(entry);
        }
        entries.push(entry);
      }
      validatePlugins(entries.map(entry => entry.manifest));
      if (this.fingerprint(entries) !== fingerprint) { return false; }
      for (const entry of pending) { this.retained.set(entry.manifest.id, entry); }
      pending.length = 0;
      if (scopes) { this.limits.set(runId, new Set(scopes)); }
      this.leases.set(runId, entries);

      return true;
    } catch (error) {
      console.error('Plugin snapshot unavailable', runId, error);

      return false;
    } finally {
      for (const entry of pending) { this.release(entry); }
    }
  }

  catalog(): PluginCatalog {
    return { revision: this.revision, enabled: this.entries().map(entry => entry.manifest), installed: [...this.installed.values()].map(plugin => plugin.manifest) };
  }
  entries(runId?: string): Entry[] { return (runId && this.leases.get(runId)) || [...this.active.values()]; }
  skills(runId?: string) { return combineSkills(this.core, this.entries(runId)); }
  restrict(runId: string, scopes: readonly string[]) {
    if (!this.leases.has(runId)) { return; }
    this.limits.set(runId, new Set(scopes));
    this.services.database.db.prepare("UPDATE app_plugin_runs SET snapshot=json_set(snapshot,'$.scopes',json(?)) WHERE run_id=?")
      .run(JSON.stringify(scopes), runId);
  }
  instructions(runId: string, task: CreateRunRequest['task']) {
    return this.entries(runId).map(({ manifest }) => {
      if (manifest.composerMode && task.kind === 'agent' && task.pluginPreferences && Object.hasOwn(task.pluginPreferences, manifest.id)) {
        return 'The user selected the ' + manifest.composerMode.skill + ' skill for this turn. Read it and use pluginPreferences["' + manifest.id + '"] as defaults. Explicit user requirements take priority.';
      }

      return manifest.instructions;
    }).filter(Boolean).join('\n');
  }

  scopes(runId: string, base: readonly import('./security/tool-token-store.js').ToolScope[] = []) {
    const limit = this.limits.get(runId);
    const scopes = this.entries(runId).flatMap(entry => entry.instance.tools?.flatMap(tool => tool.requiredScopes) ?? []);

    return [...new Set([...base, ...scopes])].filter(scope => !limit || limit.has(scope));
  }
  acquire(runId: string, request?: CreateRunRequest) {
    const entries = this.entries();

    if (request) {
      const target = request.task.kind === 'plugin' ? this.active.get(request.task.pluginId)?.instance : undefined;

      if (request.task.kind === 'plugin' && !target?.start && !target?.prepareTask) {
        throw new HTTPError(409, 'PLUGIN_UNAVAILABLE', 'The requested plugin is unavailable.');
      }
      if (request.task.kind === 'agent' && request.task.pluginPreferences) {
        for (const id of Object.keys(request.task.pluginPreferences)) {
          if (!this.active.get(id)?.instance.validate) { throw new HTTPError(409, 'PLUGIN_UNAVAILABLE', 'Plugin preferences unavailable.'); }
        }
      }
      for (const { instance } of entries) { instance.validate?.(request); }
    }
    const snapshot = { ids: entries.map(entry => entry.manifest.id), fingerprint: this.fingerprint(entries) };

    this.services.database.db.prepare('INSERT INTO app_plugin_runs VALUES(?,?)').run(runId, JSON.stringify(snapshot));
    this.leases.set(runId, entries);
  }
  private releaseIdle(entry: Entry) {
    if (this.retained.get(entry.manifest.id) === entry && !this.held.has(entry) && !this.leased(entry)) {
      this.retained.delete(entry.manifest.id);
      this.release(entry);
    }
  }

  end(runId: string) {
    const entries = this.leases.get(runId) ?? [];

    this.services.database.db.prepare('DELETE FROM app_plugin_runs WHERE run_id=?').run(runId);
    this.leases.delete(runId);
    this.limits.delete(runId);
    for (const entry of entries) { this.releaseIdle(entry); }
  }
  close() {
    for (const entry of new Set([...this.active.values(), ...[...this.leases.values()].flat()])) { this.release(entry); }
    this.leases.clear();
    this.active.clear();
    this.retained.clear();
  }
}
