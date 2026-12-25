import { canonicalSerialize, pluginOverrides, resolvePluginConfig } from '@galacean/artis-app-protocol';
import type {
  PluginManifest,
  PluginSettings,
  PluginSettingsUpdate,
  PluginValues,
  PluginOverrides,
} from '@galacean/artis-app-protocol';
import { HTTPError } from '../http/errors.js';
import type { AgentDatabase } from './database.js';

export type ProjectPluginSettings = { plugin: string; identity: string; values: PluginValues }[];

/** @hidden */
export function configIdentity(plugin: PluginManifest): string {
  return plugin.userPackage?.fingerprint ?? 'official:' + plugin.id;
}

function invalid(): never { throw new HTTPError(400, 'PLUGIN_SETTINGS_INVALID', '请检查插件配置的类型、范围和可选值。'); }

/** Save service-level and project-level plugin preferences. Service-level settings use an empty scope ID. Browser user preferences are stored by the client. */
export class PluginSettingsStore {
  constructor(private readonly database: AgentDatabase) {}

  private readScope(id: string, identity: string, scopeId: string): PluginOverrides {
    const row = this.database.db.prepare('SELECT revision,values_json FROM app_plugin_settings WHERE plugin_id=? AND identity=? AND scope_id=?')
      .get(id, identity, scopeId) as { revision: number; values_json: string } | undefined;

    return { revision: row?.revision ?? 0, values: row ? JSON.parse(row.values_json) as PluginValues : {} };
  }

  read(plugin: PluginManifest, projectId?: string): PluginSettings {
    const identity = configIdentity(plugin);

    return {
      identity, service: this.readScope(plugin.id, identity, ''),
      ...(projectId ? { project: this.readScope(plugin.id, identity, projectId) } : {}),
    };
  }

  resolve(plugin: PluginManifest, projectId?: string): PluginValues {
    return resolvePluginConfig(plugin.config ?? {}, this.read(plugin, projectId));
  }

  agentValues(plugin: PluginManifest, projectId: string): PluginValues {
    const values = this.resolve(plugin, projectId);

    return Object.fromEntries(Object.entries(values).filter(([key]) => {
      const field = plugin.config?.[key];

      return field?.agent === true && field.scope !== 'user';
    }));
  }

  private write(plugin: string, identity: string, scopeId: string, values: PluginValues) {
    this.database.db.prepare(`INSERT INTO app_plugin_settings(plugin_id,identity,scope_id,values_json,revision,updated_at)
      VALUES (?,?,?,?,1,?) ON CONFLICT(plugin_id,identity,scope_id) DO UPDATE SET
      values_json=excluded.values_json, revision=revision+1, updated_at=excluded.updated_at`)
      .run(plugin, identity, scopeId, canonicalSerialize(values), Date.now());
  }

  update(plugin: PluginManifest, projectId: string | undefined, change: PluginSettingsUpdate): PluginSettings {
    if (!change || !plugin.config || change.identity !== configIdentity(plugin) ||
        Object.keys(change).some(key => !['identity', 'service', 'project'].includes(key)) ||
        (!change.service && !change.project) || (change.project !== undefined && !projectId)) { invalid(); }

    return this.database.db.transaction(() => {
      if (projectId && !this.database.db.prepare('SELECT 1 FROM projects WHERE id=?').get(projectId)) {
        throw new HTTPError(404, 'PROJECT_NOT_FOUND', '项目不存在。');
      }
      const before = this.read(plugin, projectId);

      for (const scope of ['service', 'project'] as const) {
        const patch = change[scope];

        if (patch === undefined) { continue; }
        if (!patch || !Number.isSafeInteger(patch.revision) || Object.keys(patch).some(key => !['revision', 'values'].includes(key))) { invalid(); }
        const current = before[scope]!;

        if (patch.revision !== current.revision) { throw new HTTPError(409, 'PLUGIN_SETTINGS_CONFLICT', '配置已更新，请重新打开后再修改。'); }
        let values: PluginValues;

        try { values = pluginOverrides(plugin.config!, scope, patch.values); } catch { invalid(); }
        if (canonicalSerialize(values) !== canonicalSerialize(current.values)) {
          this.write(plugin.id, before.identity, scope === 'project' ? projectId! : '', values);
        }
      }

      return this.read(plugin, projectId);
    })();
  }

  /** @hidden */
  snapshot(projectId: string): ProjectPluginSettings {
    const rows = this.database.db.prepare(`SELECT plugin_id AS plugin,identity,values_json FROM app_plugin_settings
      WHERE scope_id=? AND values_json!='{}' ORDER BY plugin_id,identity`).all(projectId) as { plugin: string; identity: string; values_json: string }[];

    return rows.map(({ plugin, identity, values_json }) => ({ plugin, identity, values: JSON.parse(values_json) as PluginValues }));
  }

  /**
   * Reset project settings within the canvas restore transaction, preserving the revision number to reject expired writes.
   * @hidden
   */
  restore(projectId: string, snapshot: ProjectPluginSettings) {
    for (const row of this.snapshot(projectId)) {
      if (!snapshot.some(other => other.plugin === row.plugin && other.identity === row.identity)) {
        this.write(row.plugin, row.identity, projectId, {});
      }
    }
    for (const row of snapshot) {
      this.write(row.plugin, row.identity, projectId, row.values);
    }
  }
}
