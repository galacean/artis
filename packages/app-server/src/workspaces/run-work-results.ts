import { isPluginPackageFile, pluginPackageLimit } from '@galacean/artis-app-protocol';
import type { WorkResult, WorkResults } from '@galacean/artis-app-protocol';
import { parseJSON } from '@galacean/artis-workspace';
import type { Generation, WorkState } from '@galacean/artis-workspace';
import type { AgentDatabase } from '../storage/database.js';

function packageReference(generation: Generation): WorkResult['pluginPackage'] {
  const metadata = generation.items[0]?.extension?.artisWorkspace as { source?: string } | undefined;
  const name = metadata?.source;

  if (!name || !isPluginPackageFile(name)) { return undefined; }
  const resource = generation.resources.find(file => file.path === name);

  return resource && resource.size <= pluginPackageLimit ? { hash: resource.hash, size: resource.size } : undefined;
}

type Saved = { pluginPackage?: WorkResult['pluginPackage']; inputHash: string; generationId: string; revision: number; itemIds: string[]; removed: boolean };
type Entry = { inputHash: string; result: WorkResult; saved?: Saved };
const conflicts = new Set(['SOURCE_CONFLICT', 'FILE_OWNERSHIP_CONFLICT', 'REFERENCE_IMMUTABLE', 'IDENTITY_CONFLICT']);
const title = (value: string | undefined, workId: string): string => (value?.trim() || workId).slice(0, 256);
const diagnostics = (values: WorkResult['diagnostics']): WorkResult['diagnostics'] => values.slice(0, 20).map(value => ({
  code: value.code.slice(0, 128), message: (value.message || value.code).slice(0, 2000), ...(value.file ? { file: value.file.slice(0, 512) } : {}),
}));

/** A temporary receipt journal survives host restarts; final results live in Run events. */
export class RunWorkResults {
  private unavailable = new Set<string>();
  constructor(private readonly database: AgentDatabase) {
    database.db.exec('CREATE TABLE IF NOT EXISTS code_run_work_results(run_id TEXT NOT NULL,work_id TEXT NOT NULL,entry_json TEXT NOT NULL,PRIMARY KEY(run_id,work_id))');
  }
  private read(runId: string, workId: string): Entry | undefined {
    try {
      const row = this.database.db.prepare('SELECT entry_json FROM code_run_work_results WHERE run_id=? AND work_id=?').get(runId, workId) as { entry_json: string } | undefined;

      return row ? parseJSON<Entry>(row.entry_json) : undefined;
    } catch {
 this.unavailable.add(runId);

 return undefined;
}
  }
  private write(runId: string, workId: string, entry: Entry): void {
    try {
      this.database.db.prepare('INSERT OR REPLACE INTO code_run_work_results VALUES(?,?,?)').run(runId, workId, JSON.stringify(entry));
    } catch { this.unavailable.add(runId); }
  }
  has(runId: string, workId: string): boolean { return this.read(runId, workId) !== undefined; }
  observe(runId: string, work: WorkState, hasSavedVersion: boolean): void {
    const prior = this.read(runId, work.workId);
    const same = prior?.inputHash === (work.inputHash ?? '');
    const saved = prior?.saved;
    const accepted = saved !== undefined && saved.inputHash === work.inputHash;
    const status: WorkResult['status'] = accepted ? saved.removed ? 'removed' : 'saved'
      : work.status === 'invalid' || work.status === 'missing' ? 'invalid'
        : same && prior && ['conflict', 'failed'].includes(prior.result.status) ? prior.result.status : 'unsaved';
    const result: WorkResult = {
      workId: work.workId, title: title(work.generation?.items[0]?.name ?? prior?.result.title, work.workId),
      status, generationId: work.generation?.id,
      pluginPackage: accepted && !saved.removed ? saved.pluginPackage : undefined,
      itemIds: accepted ? saved.itemIds : [], revision: accepted ? saved.revision : undefined,
      hasSavedVersion: hasSavedVersion || (saved !== undefined && !saved.removed),
      diagnostics: status === 'invalid' ? diagnostics(work.diagnostics)
        : same && prior && ['conflict', 'failed'].includes(status) ? prior.result.diagnostics : [],
    };

    if (same && prior && JSON.stringify(prior.result) === JSON.stringify(result)) { return; }
    this.write(runId, work.workId, { inputHash: work.inputHash ?? '', saved, result });
  }
  saved(runId: string, generation: Generation, receipt: { generationId: string; revision: number; itemIds: string[] }): void {
    const saved: Saved = { ...receipt, pluginPackage: packageReference(generation), inputHash: generation.inputHash, removed: generation.operation === 'delete' };
    const prior = this.read(runId, generation.workId);
    const result: WorkResult = {
      workId: generation.workId, title: title(generation.items[0]?.name ?? prior?.result.title, generation.workId),
      status: saved.removed ? 'removed' : 'saved', generationId: receipt.generationId, revision: receipt.revision,
      pluginPackage: saved.removed ? undefined : saved.pluginPackage,
      itemIds: receipt.itemIds, hasSavedVersion: !saved.removed, diagnostics: [],
    };

    this.write(runId, generation.workId, { inputHash: generation.inputHash, saved, result });
  }
  failed(runId: string, generation: Generation, error: unknown): void {
    const prior = this.read(runId, generation.workId);

    // An error refreshing sibling workspaces does not undo a committed transaction.
    if (prior?.saved?.inputHash === generation.inputHash) { return; }
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'SAVE_FAILED';
    const result: WorkResult = {
      workId: generation.workId, title: title(generation.items[0]?.name, generation.workId),
      status: conflicts.has(code) ? 'conflict' : 'failed', generationId: generation.id, itemIds: [],
      hasSavedVersion: prior?.result.hasSavedVersion ?? generation.baseHash !== null,
      diagnostics: diagnostics([{ code, message: error instanceof Error ? error.message : String(error) }]),
    };

    this.write(runId, generation.workId, { inputHash: generation.inputHash, saved: prior?.saved, result });
  }
  summary(runId: string, confirmed: boolean): WorkResults {
    try {
      const rows = this.database.db.prepare('SELECT entry_json FROM code_run_work_results WHERE run_id=? ORDER BY work_id').all(runId) as { entry_json: string }[];
      const items = rows.map(row => parseJSON<Entry>(row.entry_json).result);

      const reliable = confirmed && !this.unavailable.has(runId) && items.length <= 256;

      return { items: items.slice(0, 256).map(item => !reliable && item.status === 'unsaved' ? { ...item, status: 'unknown' } : item), confirmed: reliable };
    } catch { return { items: [], confirmed: false }; }
  }
  clear(runId: string): void {
    try { this.database.db.prepare('DELETE FROM code_run_work_results WHERE run_id=?').run(runId); } catch { /* Report cleanup must not prevent releasing an execution lease. */ }
    this.unavailable.delete(runId);
  }
}
