import { setTimeout as delay } from 'node:timers/promises';
import { compileWork, checkDocumentView, webProject, validateProjectFiles } from '@galacean/artis-workspace/node';
import { parseJSON, WORKSPACE_PROTOCOL_VERSION } from '@galacean/artis-workspace';
import path from 'node:path';
import { canonicalSerialize, describeDocument, isEditableDocumentSource } from '@galacean/artis-app-protocol';
import type {
  DocumentEditRequest,
  DocumentSources,
  PluginManifest,
  ProjectDocument,
  CreateDocumentPreviewRequest,
  WorkResults,
  SharedCanvasItem,
} from '@galacean/artis-app-protocol';
import { mkdir, mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { WorkspaceClient } from '@galacean/artis-workspace/client';
import { WorkspaceError } from '@galacean/artis-workspace';
import type {
  CanvasItem,
  SourceFile,
  Resource,
  WorkspaceConflict,
  Generation,
  WorkspaceInstructionFormat,
  RuntimeState,
} from '@galacean/artis-workspace';
import {
  mediaTypeExtension,
  outputClaims,
  receiptPath,
  validateItems,
  parseDeclaration,
} from '@galacean/artis-workspace/node';
import type { RuntimeHandle, WorkspaceProvider } from '@galacean/artis-workspace/node';
import {
  createResourceReference,
  parseResourceReference,
  RESOURCE_REFERENCE_TOKEN_PATTERN,
} from '@galacean/artis-app-protocol';
import { documentReplacements } from './document-edits.js';
import type { BuiltInSkillCatalog } from '../skills/built-in-skills.js';
import { stageBuiltInSkills } from '../skills/stage-skills.js';
import type { PluginHost } from '../plugin-host.js';
import type { DocumentSnapshot } from './document-preview.js';
import { RunWorkResults } from './run-work-results.js';
import type { AgentDatabase } from '../storage/database.js';
import type { WorkspaceCanvasStore } from '../storage/workspace-canvas-store.js';
import { WorkspaceObjectStore, contentHash } from './object-store.js';
import { RuntimeLifecycle } from './runtime-lifecycle.js';
import { ProjectCatalog } from './project-catalog.js';
import { CheckpointStore, snapshotHash } from './checkpoints.js';
import type { Checkpoint, CheckpointSnapshot, ProjectRestoration } from './checkpoints.js';
type FileMap = Record<string, SourceFile>;
export type WorkspaceRecord = {
  id: string;
  projectId: string;
  conversationId: string;
  provider: string;
  baseRevision: number;
  epoch: number;
  baseline: FileMap;
  baseItems: CanvasItem[];
  status?: string;
  rootPath?: string;
  /** The execution directory was rebuilt; native sessions must start fresh. */
  recreated?: boolean;
};
export type WorkspaceReceipt = {
  submissionId: string;
  revision: number;
  generationId: string;
  itemIds: string[];
};
const clone = <T>(value: T): T => structuredClone(value);

type WorkspacePlugins = { plugins: PluginManifest[]; skills: BuiltInSkillCatalog };

export class WorkspaceProjectHost {
  readonly objects: WorkspaceObjectStore;
  private readonly lifecycle: RuntimeLifecycle<WorkspaceRecord>;
  private readonly catalog: ProjectCatalog;
  private readonly checkpointStore: CheckpointStore;
  private handles = new Map<string, RuntimeHandle>();
  private connections = new Map<string, () => void>();
  private providers = new Map<string, WorkspaceProvider>();
  plugins?: PluginHost;
  private readonly formats = new Map<string, WorkspaceInstructionFormat>();
  private runOwners = new Map<string, string>();
  private runEpochs = new Map<string, number>();
  private monitors = new Map<string, { controller: AbortController; task: Promise<void> }>();
  private acceptTails = new Map<string, Promise<unknown>>();
  private readonly syncTails = new Map<string, Promise<void>>();
  private closed = false;
  private bindingDirty = new Set<string>();
  private bindingTails = new Map<string, Promise<void>>();
  private tempInputs = new Map<string, Map<string, string>>();
  private runInputs = new Map<string, Map<string, string>>();
  private readonly workResults: RunWorkResults;
  private readonly runAccepts = new Map<string, Set<Promise<unknown>>>();
  private readonly closingRuns = new Set<string>();
  private readonly sealedRuns = new Set<string>();
  private readonly restorationListeners = new Set<(projectId: string) => Promise<void>>();
  constructor(private readonly database: AgentDatabase, private readonly canvases: WorkspaceCanvasStore, readonly dataDirectory: string, readonly defaultProvider = 'local', idleMs?: number) {
    this.lifecycle = new RuntimeLifecycle(idleMs);
    this.objects = new WorkspaceObjectStore(path.join(dataDirectory, 'objects'));
    this.checkpointStore = new CheckpointStore(database.db);
    database.db.exec(`
      CREATE TABLE IF NOT EXISTS code_projects(project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, revision INTEGER NOT NULL DEFAULT 0, epoch INTEGER NOT NULL DEFAULT 0, files_json TEXT NOT NULL DEFAULT '{}', items_json TEXT NOT NULL DEFAULT '[]', hidden_json TEXT NOT NULL DEFAULT '[]');
      CREATE TABLE IF NOT EXISTS code_workspaces(id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, provider TEXT NOT NULL, baseline_json TEXT NOT NULL, base_items_json TEXT NOT NULL, base_revision INTEGER NOT NULL, epoch INTEGER NOT NULL, root_path TEXT, UNIQUE(project_id,conversation_id));
      CREATE TABLE IF NOT EXISTS code_submissions(id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, fingerprint TEXT NOT NULL, receipt_json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS code_workspace_runs(workspace_id TEXT PRIMARY KEY REFERENCES code_workspaces(id) ON DELETE CASCADE,run_id TEXT NOT NULL,epoch INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS code_workspace_blocks(workspace_id TEXT PRIMARY KEY REFERENCES code_workspaces(id) ON DELETE CASCADE,reason TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS code_revisions(project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, revision INTEGER NOT NULL, files_json TEXT NOT NULL, items_json TEXT NOT NULL, hidden_json TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(project_id,revision));
      CREATE TABLE IF NOT EXISTS code_resources(project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, hash TEXT NOT NULL, media_type TEXT NOT NULL, size INTEGER NOT NULL, PRIMARY KEY(project_id,hash));
      CREATE TABLE IF NOT EXISTS code_run_inputs(run_id TEXT PRIMARY KEY,inputs_json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS code_work_nodes(project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,node_id TEXT NOT NULL,work_id TEXT NOT NULL,PRIMARY KEY(project_id,node_id));
      CREATE TABLE IF NOT EXISTS code_works(project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,work_id TEXT NOT NULL,hash TEXT NOT NULL,generation_json TEXT NOT NULL,deleted INTEGER NOT NULL DEFAULT 0,presented INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(project_id,work_id));
      CREATE TABLE IF NOT EXISTS code_work_bases(workspace_id TEXT NOT NULL REFERENCES code_workspaces(id) ON DELETE CASCADE,work_id TEXT NOT NULL,hash TEXT NOT NULL,files_json TEXT NOT NULL,PRIMARY KEY(workspace_id,work_id));
      CREATE TABLE IF NOT EXISTS code_conflicts(workspace_id TEXT NOT NULL REFERENCES code_workspaces(id) ON DELETE CASCADE,path TEXT NOT NULL,conflict_json TEXT NOT NULL,PRIMARY KEY(workspace_id,path));
      CREATE TABLE IF NOT EXISTS code_resource_claims(project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, hash TEXT NOT NULL, owner TEXT NOT NULL, origin TEXT NOT NULL, PRIMARY KEY(project_id,hash,owner));
      CREATE TABLE IF NOT EXISTS code_workspace_sandboxes(workspace_id TEXT PRIMARY KEY REFERENCES code_workspaces(id) ON DELETE CASCADE,external_id TEXT NOT NULL);
    `);
    this.catalog = new ProjectCatalog(database.db);
    this.workResults = new RunWorkResults(database);
  }
  registerProvider(name: string, provider: WorkspaceProvider): void { this.providers.set(name, provider); }
  restoration(projectId: string): ProjectRestoration | undefined { return this.checkpointStore.restoration(projectId); }
  onRestored(listener: (projectId: string) => Promise<void>): () => void {
    this.restorationListeners.add(listener);

    return () => { this.restorationListeners.delete(listener); };
  }
  async importResource(projectId: string, bytes: Buffer, mediaType: string, fileName: string, origin: string, owner = `import-${randomUUID()}`): Promise<{
    path: string;
    fileName: string;
    mimeType: string;
    size: number;
  }> {
    const hash = await this.objects.put(bytes);

    return this.registerResource(projectId, hash, bytes.length, mediaType, fileName, origin, owner);
  }
  async registerResource(projectId: string, hash: string, size: number, mediaType: string, fileName: string, origin: string, owner = `import-${randomUUID()}`) {
    // A content object has one authoritative MIME within a project.
    const existing = this.database.db.prepare('SELECT media_type FROM code_resources WHERE project_id=? AND hash=?').get(projectId, hash) as { media_type: string } | undefined;

    mediaType = existing?.media_type ?? mediaType;
    const extension = (mediaTypeExtension(mediaType) ?? fileName.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '')) || 'bin';
    const relative = `references/${hash}.${extension}`;

    this.database.db.transaction(() => {
      const project = this.project(projectId);
      const files: FileMap = parseJSON(project.files_json);

      files[relative] = { path: relative, hash, size };
      this.catalog.record(projectId, hash, fileName, origin);
      this.database.db.prepare('INSERT OR IGNORE INTO code_resources VALUES(?,?,?,?)').run(projectId, hash, mediaType, size);
      this.database.db.prepare('INSERT OR IGNORE INTO code_resource_claims VALUES(?,?,?,?)').run(projectId, hash, owner, origin);
      this.database.db.prepare('UPDATE code_projects SET revision=revision+1,files_json=? WHERE project_id=?').run(JSON.stringify(files), projectId);
    })();

    await this.synchronizeIdle(projectId);

    return { path: createResourceReference(hash, extension), fileName, mimeType: mediaType, size };
  }
  async releaseResource(projectId: string, reference: string, owner: string): Promise<void> {
    const resource = parseResourceReference(reference);

    if (!resource) { throw new WorkspaceError('RESOURCE_INVALID', '资源引用无效。'); }
    const canvas = await this.canvases.get(projectId);

    this.database.db.transaction(() => {
      this.database.db.prepare('DELETE FROM code_resource_claims WHERE project_id=? AND hash=? AND owner=?').run(projectId, resource.hash, owner);
      if (this.database.db.prepare('SELECT 1 FROM code_resource_claims WHERE project_id=? AND hash=?').get(projectId, resource.hash)) { return; }
      const usedByWork = this.workRows(projectId).some(row => !row.deleted && parseJSON<Generation>(row.generation_json).resources.some(file => file.hash === resource.hash));

      if (usedByWork || JSON.stringify(canvas?.items ?? []).includes(`artis-resource:${resource.hash}`)) { return; }
      const project = this.project(projectId);
      const files: FileMap = parseJSON(project.files_json);

      for (const [name, file] of Object.entries(files)) {
        if (name.startsWith('references/') && file.hash === resource.hash) { delete files[name]; }
      }
      this.database.db.prepare('UPDATE code_projects SET revision=revision+1,files_json=? WHERE project_id=?').run(JSON.stringify(files), projectId);
      // Keep immutable bytes and project authorization for checkpoints/history; object GC is separate.
    })();
    await this.synchronizeIdle(projectId);
  }
  private retainedTypes(projectId: string) {
    const retained: Record<string, string> = {};

    for (const row of this.workRows(projectId)) {
      if (row.deleted) { continue; }
      const metadata = parseJSON<Generation>(row.generation_json).items[0]?.extension?.artisWorkspace as { viewType?: string } | undefined;

      if (metadata?.viewType) { retained[row.work_id] = metadata.viewType; }
    }

    return retained;
  }

  private pluginChanges: Promise<void> = Promise.resolve();

  private serializePluginFiles<T>(work: () => Promise<T>): Promise<T> {
    const next = this.pluginChanges.then(work);

    this.pluginChanges = next.then(() => undefined, () => undefined);

    return next;
  }

  private workspacePlugins(projectId: string, plugins: PluginManifest[]) {
    return plugins.map(plugin => ({
      id: plugin.id, version: plugin.version, views: plugin.views, instructions: plugin.instructions,
      settings: plugin.config ? this.plugins?.settings.agentValues(plugin, projectId) : undefined,
    }));
  }

  private async writePlugins(row: { id: string; project_id: string; conversation_id: string }, snapshot: WorkspacePlugins) {
    const handle = this.handles.get(row.id);

    if (!handle || this.runOwners.has(row.id)) { return; }
    const release = await this.lifecycle.retain(row.conversation_id);

    try {
      await new WorkspaceClient(handle.connection).prepareAgent(this.formats.get(row.id) ?? 'AGENTS.md', this.workspacePlugins(row.project_id, snapshot.plugins), this.retainedTypes(row.project_id));
      // Remote clients receive instructions over the workspace API and read Skills through MCP.
      if (handle.hostRootPath) { await stageBuiltInSkills(handle.hostRootPath, snapshot.skills); }
    } finally { release(); }
  }

  private pluginWorkspaces() {
    return this.database.db.prepare('SELECT id,project_id,conversation_id FROM code_workspaces').all() as { id: string; project_id: string; conversation_id: string }[];
  }

  switchPlugins(next: WorkspacePlugins, previous: WorkspacePlugins, commit: () => void) {
    return this.serializePluginFiles(async () => {
      const rows = this.pluginWorkspaces().filter(row => this.handles.has(row.id) && !this.runOwners.has(row.id));
      const touched: typeof rows = [];

      try {
        for (const row of rows) {
          touched.push(row);
          await this.writePlugins(row, next);
        }
        commit();
      } catch (error) {
        for (const row of touched.reverse()) {
          try { await this.writePlugins(row, previous); } catch (rollbackError) { console.warn('Cannot refresh idle workspace until it reconnects', row.id, rollbackError); }
        }
        throw error;
      }
    });
  }

  refreshPlugins(onlyId: string) {
    return this.serializePluginFiles(async () => {
      const row = this.pluginWorkspaces().find(item => item.id === onlyId);

      if (row && this.plugins) {
        await this.writePlugins(row, { plugins: this.plugins.catalog().enabled, skills: this.plugins.skills() });
      }
    });
  }

  async prepareRun(projectId: string, conversationId: string, runId: string, provider = this.defaultProvider, instructionFormat: WorkspaceInstructionFormat = 'AGENTS.md'): Promise<WorkspaceRecord & { instructionsHash: string }> {
    const workspace = await this.open(projectId, conversationId, provider);

    return this.serializePluginFiles(() => this.claimWorkspace(workspace, runId, instructionFormat));
  }

  private async claimWorkspace(workspace: WorkspaceRecord, runId: string, instructionFormat: WorkspaceInstructionFormat) {
    const { projectId, conversationId } = workspace;

    if (this.database.db.prepare('SELECT workspace_id FROM code_workspace_blocks WHERE workspace_id=?').get(workspace.id)) {
      throw new WorkspaceError('WORKSPACE_BLOCKED', '上次远程执行尚未确认停止，工作区草稿保留；请先确认沙箱任务状态。', 409);
    }
    if (this.runOwners.has(workspace.id)) {
      throw new WorkspaceError('WORKSPACE_BUSY', '此工作区已有运行任务。', 409);
    }
    const release = await this.lifecycle.retain(conversationId);
    const client = new WorkspaceClient(this.connection(projectId, conversationId).connection);
    const catalog = this.plugins?.entries(runId).map(entry => entry.manifest) ?? [];

    this.formats.set(workspace.id, instructionFormat);
    const { instructionsHash } = await client.prepareAgent(instructionFormat, this.workspacePlugins(projectId, catalog), this.retainedTypes(projectId)).catch(error => { release(); throw error; });
    const initial = await client.check().finally(release);

    if (this.runOwners.has(workspace.id)) {
      throw new WorkspaceError('WORKSPACE_BUSY', '此工作区已有运行任务。', 409);
    }
    const inputs = initial.works.map(work => [work.workId, work.inputHash ?? ''] as [string, string]);

    this.runInputs.set(runId, new Map(inputs));
    this.database.db.prepare('INSERT OR REPLACE INTO code_run_inputs VALUES(?,?)').run(runId, JSON.stringify(inputs));
    this.runOwners.set(workspace.id, runId);
    this.runEpochs.set(runId, this.project(projectId).epoch);
    this.database.db.prepare('INSERT INTO code_workspace_runs VALUES(?,?,?)').run(workspace.id, runId, this.project(projectId).epoch);

    return { ...workspace, instructionsHash };
  }
  async resumeRun(projectId: string, conversationId: string, runId: string): Promise<WorkspaceRecord> {
    const workspace = this.find(projectId, conversationId);
    const saved = workspace && this.database.db.prepare('SELECT run_id,epoch FROM code_workspace_runs WHERE workspace_id=?').get(workspace.id) as {
      run_id: string;
      epoch: number;
    } | undefined;

    if (!workspace || !saved || saved.run_id !== runId) {
      throw new WorkspaceError('RECOVERY_MISSING', '缺少远程任务工作区租约。', 409);
    }
    const inputs = this.database.db.prepare('SELECT inputs_json FROM code_run_inputs WHERE run_id=?').get(runId) as { inputs_json: string } | undefined;

    if (inputs) { this.runInputs.set(runId, new Map(parseJSON<[string, string][]>(inputs.inputs_json))); }
    this.runOwners.set(workspace.id, runId);
    this.runEpochs.set(runId, saved.epoch);

    return this.open(projectId, conversationId);
  }
  blockRun(projectId: string, conversationId: string, reason: string): void {
    const workspace = this.find(projectId, conversationId);

    if (workspace) {
      this.database.db.prepare('INSERT OR REPLACE INTO code_workspace_blocks VALUES(?,?)').run(workspace.id, reason);
    }
  }
  releaseRun(projectId: string, conversationId: string, runId: string): void {
    const workspace = this.find(projectId, conversationId);

    if (workspace && this.runOwners.get(workspace.id) === runId) {
      this.runOwners.delete(workspace.id);
      if (this.plugins && this.plugins.entries(runId).map(e => e.manifest.id).join() !== this.plugins.catalog().enabled.map(e => e.id).join()) {
        void this.refreshPlugins(workspace.id).catch(error => console.warn('Workspace plugin refresh failed', error));
      }
      this.lifecycle.touch(conversationId);
    }
    this.runEpochs.delete(runId);
    this.runInputs.delete(runId);
    this.closingRuns.delete(runId);
    this.sealedRuns.delete(runId);
    this.runAccepts.delete(runId);
    this.workResults.clear(runId);
    this.database.db.prepare('DELETE FROM code_run_inputs WHERE run_id=?').run(runId);
    this.database.db.prepare('DELETE FROM code_workspace_runs WHERE run_id=?').run(runId);
  }
  private observeRunState(projectId: string, runId: string, state: RuntimeState): void {
    const initial = this.runInputs.get(runId);

    if (!initial || this.sealedRuns.has(runId)) { return; }
    const savedWorks = new Set(this.workRows(projectId).filter(row => !row.deleted).map(row => row.work_id));

    for (const work of state.works) {
      if (initial.get(work.workId) === (work.inputHash ?? '') && !this.workResults.has(runId, work.workId)) { continue; }

      this.workResults.observe(runId, work, savedWorks.has(work.workId));
    }
  }
  private recordRunSave(runId: string | undefined, generation: Generation, receipt: WorkspaceReceipt): void {
    if (!runId || !this.runInputs.has(runId) || this.sealedRuns.has(runId)) { return; }
    if (this.runInputs.get(runId)!.get(generation.workId) === generation.inputHash && !this.workResults.has(runId, generation.workId)) { return; }
    try { this.workResults.saved(runId, generation, receipt); } catch { /* Reporting never rolls back a committed work. */ }
  }
  private recordRunFailure(runId: string | undefined, generation: Generation, error: unknown): void {
    if (runId && this.runInputs.has(runId) && !this.sealedRuns.has(runId)) {
      try { this.workResults.failed(runId, generation, error); } catch { /* Preserve the original save error. */ }
    }
  }
  /** Read-only final collection: stopping a task never starts another check or save. */
  async finishRunResults(projectId: string, conversationId: string, runId: string): Promise<WorkResults | undefined> {
    if (!this.runInputs.has(runId)) { return; }
    this.closingRuns.add(runId);
    let confirmed = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error('Work results timed out.')), 5000); });

    try {
      await Promise.race([Promise.allSettled([...(this.runAccepts.get(runId) ?? [])]), deadline]);
      // A watcher scan may still be running after a successful save. Read its final
      // state within the same deadline, without starting another check or publication.
      const client = new WorkspaceClient(this.connection(projectId, conversationId).connection);
      const signal = AbortSignal.timeout(5000);
      let state = await Promise.race([client.state(signal), deadline]);

      while (state.status === 'checking' || state.status === 'starting') {
        await Promise.race([delay(50), deadline]);
        state = await Promise.race([client.state(signal), deadline]);
      }
      this.observeRunState(projectId, runId, state);
      confirmed = state.status !== 'closed' && state.diagnostics.length === 0;
    } catch { confirmed = false; } finally {
      clearTimeout(timer);
      this.sealedRuns.add(runId);
    }

    return this.workResults.summary(runId, confirmed);
  }
  inputPath(projectId: string, reference: string): string {
    const selected = parseResourceReference(reference)?.hash;

    if (!selected) {
      throw new WorkspaceError('RESOURCE_INVALID', '输入必须使用项目资源引用。');
    }
    const files: FileMap = parseJSON(this.project(projectId).files_json);
    const matches = Object.values(files).filter(file => file.hash === selected);
    const file = matches.find(file => file.path.startsWith('references/')) ?? matches[0];

    if (!file) {
      throw new WorkspaceError('INPUT_MISSING', '输入资源未登记到当前项目。');
    }

    return file.path;
  }
  /** File plugins operate through the same checks, optimistic writes and save receipts as Agent edits. */
  async publishPluginWork(
    projectId: string, conversationId: string, runId: string,
    request: { workId: string; viewType?: string; expectedVersion?: string },
    compile: (sources: { list(directory: string): Promise<string[]>; read(path: string): Promise<string> }) => Promise<Record<string, string>>,
    signal?: AbortSignal,
  ) {
    const { workId, viewType, expectedVersion } = request;
    const declaration = `works/${workId}.tsx`;
    const directory = `output/${workId}`;

    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(workId) ||
        (viewType !== undefined && !this.plugins?.entries(runId).some(entry => entry.manifest.views.some(view => view.type === viewType)))) {
      throw new WorkspaceError('PLUGIN_UNAVAILABLE', 'Invalid work ID or unavailable view.', 409);
    }
    const workspace = await this.open(projectId, conversationId);
    const release = await this.acquireRuntime(projectId, conversationId);

    try {
      const client = new WorkspaceClient(this.connection(projectId, conversationId).connection);
      const owner = this.runOwners.get(workspace.id);
      const assertActive = () => {
        signal?.throwIfAborted();
        if ((owner && owner !== runId) || owner !== this.runOwners.get(workspace.id) || this.closingRuns.has(runId) ||
            workspace.epoch !== this.project(projectId).epoch) {
          throw new WorkspaceError('RUN_CLOSED', 'Workspace changed during publication.', 409);
        }
      };

      assertActive();
      const files = await compile({
        list: directory => client.sourceFiles(directory, signal),
        async read(name) {
          if (!/^(output|scratch|references)\//.test(name)) { throw new WorkspaceError('PATH_INVALID', 'Expected a workspace file.'); }

          return (await client.file(name)).content;
        },
      });
      const parsed = parseDeclaration(files[declaration], workId);

      if (parsed.kind !== 'Document' || parsed.props.type !== viewType || parsed.props.root !== directory ||
          Object.keys(files).some(name => name !== declaration && !name.startsWith(directory + '/'))) {
        throw new WorkspaceError('PLUGIN_INVALID', 'Invalid generated package.');
      }
      const prior = this.workRows(projectId).find(row => row.work_id === workId);
      const saved = prior && parseJSON<Generation>(prior.generation_json);
      const metadata = saved?.items[0]?.extension?.artisWorkspace as { viewType?: string; root?: string } | undefined;
      const baseline = new Map(saved?.sources.map(file => [file.path, file.hash]));
      const same = saved && !prior?.deleted && baseline.size === Object.keys(files).length &&
        Object.entries(files).every(([name, body]) => contentHash(Buffer.from(body)) === baseline.get(name));

      if (same) {
        const current = await this.canvases.get(projectId);
        const itemIds = current?.items.filter(item => (item.extension?.artisWorkspace as { workId?: string } | undefined)?.workId === workId).map(item => item.id) ?? [];

        return { workId, version: saved.id, itemIds, unchanged: true };
      }
      if (prior?.deleted || prior?.hash !== expectedVersion || (saved && (metadata?.viewType !== viewType || metadata.root !== directory))) {
        throw new WorkspaceError('SOURCE_CONFLICT', 'Work ID already in use or stale version. Inspect the work before replacing it.', 409);
      }
      const existing = await client.sourceFiles(directory, signal);
      const changes = Object.entries(files).map(([name, content]) => ({ path: name, content, expectedHash: baseline.get(name) ?? null }));

      for (const relative of existing) {
        const name = directory + '/' + relative;

        if (baseline.has(name)) { continue; }
        const change = changes.find(change => change.path === name);

        if (!change || (await client.file(name)).content !== change.content) {
          throw new WorkspaceError('FILE_CONFLICT', 'Preserving a local file: ' + name, 409);
        }
        change.expectedHash = contentHash(Buffer.from(change.content));
      }
      const removed = [...baseline].filter(([name]) => !Object.hasOwn(files, name)).map(([name, hash]) => {
        if (!name.startsWith(directory + '/')) { throw new WorkspaceError('FILE_CONFLICT', 'Unexpected source file.'); }

        return { path: name, expectedHash: hash, content: null };
      });

      assertActive();
      await client.applyFiles([...changes, ...removed]);
      const work = (await client.check(signal)).works.find(item => item.workId === workId);

      if (!work?.generation || work.status !== 'ready') {
        throw new WorkspaceError('VALIDATION_FAILED', work?.diagnostics.map(item => item.message).join('\n') ?? 'Work validation failed.');
      }
      assertActive();
      if (work.generation.sources.length !== changes.length || work.generation.sources.some(file =>
        !Object.hasOwn(files, file.path) || file.hash !== contentHash(Buffer.from(files[file.path])))) {
        throw new WorkspaceError('FILE_CONFLICT', 'Work files changed during validation. Inspect the current draft before retrying.', 409);
      }
      const receipt = await this.enqueueAccept(projectId, conversationId, 'plugin-' + randomUUID(), work.generation, owner ?? null);

      return { workId, version: receipt.generationId, itemIds: receipt.itemIds, unchanged: false };
    } finally { release(); }
  }

  /** Expand one verified publication into this conversation only. Project bytes stay immutable. */
  async stagePluginVersion(projectId: string, conversationId: string, runId: string, id: string, revision: number, entry: string, files: Map<string, Buffer>): Promise<string | undefined> {
    const workspace = this.find(projectId, conversationId);

    if (!workspace || this.runOwners.get(workspace.id) !== runId) { return; }
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(id) || !Number.isSafeInteger(revision) || revision < 1 || !files.has(entry)) {
      throw new WorkspaceError('INVALID_UI_VERSION', '无效的 UI 版本或入口。');
    }
    const prefix = `references/ui/`+id+'/r'+revision;
    const client = new WorkspaceClient(this.connection(projectId, conversationId).connection);
    const outputs = new Map<string, Buffer>();
    const inputs = new Map<string, string>();

    for (const [name, bytes] of files) {
      if (name.includes('\\') || name.split('/').some(part => !part || part === '.' || part === '..') || name.startsWith('resources/')) {
        throw new WorkspaceError('INVALID_UI_FILE', '无效的 UI 依赖路径。');
      }
      if (/\.(html|css|js|md)$/i.test(name)) {
        const text = bytes.toString('utf8').replace(RESOURCE_REFERENCE_TOKEN_PATTERN, reference => {
          const resource = parseResourceReference(reference)!;
          const local = 'resources/' + resource.hash + (resource.extension ? '.' + resource.extension : '');

          inputs.set(local, resource.hash);

          return path.posix.relative(path.posix.dirname(name), local);
        });

        outputs.set(name, Buffer.from(text));
      } else { outputs.set(name, bytes); }
    }
    let remaining = 128 * 1024 * 1024;

    for (const [name, hash] of inputs) {
      remaining -= this.resource(projectId, hash).size;
      if (remaining < 0 || inputs.size > 128) { throw new WorkspaceError('UI_DEPENDENCY_LIMIT', '页面资源超出工作区读取限制。'); }
      outputs.set(name, await this.objects.read(hash));
    }
    // Write entry last. Each write refuses an unrelated or edited local file.
    const write = async (name: string, bytes: Buffer) => {
      if (this.runOwners.get(workspace.id) !== runId || this.runEpochs.get(runId) !== this.project(projectId).epoch) {
        throw new WorkspaceError('RUN_CLOSED', '运行或项目版本已变更。');
      }
      await client.putFile(prefix + '/' + name, null, bytes);
    };

    for (const [name, bytes] of outputs) {
      if (name !== entry) { await write(name, bytes); }
    }
    await write(entry, outputs.get(entry)!);

    return prefix + '/' + entry;
  }

  async stagePreview(projectId: string, conversationId: string, runId: string, bytes: Buffer): Promise<string | undefined> {
    const workspace = this.find(projectId, conversationId);

    if (!workspace || this.runOwners.get(workspace.id) !== runId) { return; }
    const client = new WorkspaceClient(this.connection(projectId, conversationId).connection);
    const hash = contentHash(bytes);
    const name = 'scratch/previews/' + contentHash(runId).slice(0, 16) + '/' + hash + '.png';

    await client.putFile(name, null, bytes);
    if (this.runOwners.get(workspace.id) !== runId) {
      await client.applyFiles([{ path: name, expectedHash: hash, content: null }]);

      return;
    }
    const temporary = this.tempInputs.get(runId) ?? new Map<string, string>();

    temporary.set(name, hash);
    this.tempInputs.set(runId, temporary);

    return name;
  }
  async clearTempInputs(projectId: string, conversationId: string, runId: string): Promise<void> {
    const inputs = this.tempInputs.get(runId);

    if (!inputs) { return; }
    this.tempInputs.delete(runId);
    const workspace = this.find(projectId, conversationId);
    const handle = workspace && this.handles.get(workspace.id);

    if (!handle) { return; }
    const client = new WorkspaceClient(handle.connection);

    for (const [name, hash] of inputs) {
      // Never delete an edited file. Offline scratch files are disposable on workspace replacement.
      await client.applyFiles([{ path: name, expectedHash: hash, content: null }]).catch(() => undefined);
    }
  }
  private async transfer(client: WorkspaceClient, file: SourceFile, expectedHash: string | null, signal?: AbortSignal): Promise<void> {
    const timeout = AbortSignal.timeout(120_000);
    const transferSignal = signal ? AbortSignal.any([timeout, signal]) : timeout;
    const stream = await this.objects.stream(file.hash, transferSignal);

    try {
      await client.putFile(file.path, expectedHash, stream, file.hash, transferSignal);
    } finally {
      if (!stream.locked) { await stream.cancel().catch(() => {}); }
    }
  }
  /** Install a single immutable input without pulling unrelated changes over active drafts. */
  async deliverInput(projectId: string, conversationId: string, runId: string, reference: string, signal?: AbortSignal): Promise<string | undefined> {
    const workspace = this.find(projectId, conversationId);

    if (!workspace || this.runOwners.get(workspace.id) !== runId) { return; }
    signal?.throwIfAborted();
    if (this.runEpochs.get(runId) !== this.project(projectId).epoch) { throw new WorkspaceError('PROJECT_RESTORED', 'Project restored.', 409); }
    const name = this.inputPath(projectId, reference);
    const hash = parseResourceReference(reference)!.hash;

    const resource = this.resource(projectId, hash);
    const client = new WorkspaceClient(this.connection(projectId, conversationId).connection);
    const fingerprint = await client.fingerprint(name);

    if (fingerprint.hash !== hash) {
      if (fingerprint.hash !== null) { throw new WorkspaceError('FILE_CONFLICT', '工作区输入已被修改，已保留本地文件。', 409); }
      if (this.runOwners.get(workspace.id) !== runId) { throw new WorkspaceError('RUN_CLOSED', '运行已结束。', 409); }
      if (this.runEpochs.get(runId) !== this.project(projectId).epoch) { throw new WorkspaceError('PROJECT_RESTORED', 'Project restored.', 409); }
      await this.transfer(client, { path: name, hash, size: resource.size }, null, signal);
      if ((await client.fingerprint(name)).hash !== hash) { throw new WorkspaceError('INPUT_MISMATCH', '文件内容校验失败。'); }
    }
    if (this.runOwners.get(workspace.id) !== runId || this.runEpochs.get(runId) !== this.project(projectId).epoch) {
      throw new WorkspaceError('RUN_CLOSED', '运行或项目版本已变更。', 409);
    }
    if (name.startsWith('references/') && workspace.baseline[name]?.hash !== hash) {
      const file = parseJSON<FileMap>(this.project(projectId).files_json)[name];

      if (file?.hash !== hash) { throw new WorkspaceError('INPUT_MISSING', '项目文件已变更。'); }
      this.database.db.prepare('UPDATE code_workspaces SET baseline_json=json_patch(baseline_json,?) WHERE id=?').run(JSON.stringify({ [name]: file }), workspace.id);
      await this.writeContext(projectId, conversationId);
    }

    return name;
  }
  private project(projectId: string): {
    revision: number;
    epoch: number;
    files_json: string;
    items_json: string;
    hidden_json: string;
  } {
    this.database.db.prepare('INSERT OR IGNORE INTO code_projects(project_id) VALUES (?)').run(projectId);

    return this.database.db.prepare('SELECT * FROM code_projects WHERE project_id=?').get(projectId) as ReturnType<WorkspaceProjectHost['project']>;
  }
  find(projectId: string, conversationId: string): WorkspaceRecord | undefined {
    const row = this.database.db.prepare('SELECT * FROM code_workspaces WHERE project_id=? AND conversation_id=?').get(projectId, conversationId) as Record<string, unknown> | undefined;

    return row ? { id: String(row.id), projectId, conversationId, provider: String(row.provider), baseRevision: Number(row.base_revision), epoch: Number(row.epoch), baseline: parseJSON(String(row.baseline_json)), baseItems: parseJSON(String(row.base_items_json)), rootPath: row.root_path ? String(row.root_path) : undefined } : undefined;
  }
  async open(projectId: string, conversationId: string, providerName?: string): Promise<WorkspaceRecord> {
    const conversation = this.database.db.prepare('SELECT id FROM conversations WHERE id=? AND project_id=?').get(conversationId, projectId) as {
      id: string;
    } | undefined;

    if (!conversation) {
      throw new WorkspaceError('CONVERSATION_MISSING', '对话不存在。', 404);
    }

    return this.lifecycle.open(conversationId, providerName,
      () => this.openRuntime(projectId, conversationId, providerName),
      () => this.retireIdle(projectId, conversationId));
  }

  /** Keep the runtime available until a proxied request (including streaming) completes. */
  async acquireRuntime(projectId: string, conversationId: string): Promise<() => void> {
    const workspace = this.find(projectId, conversationId);

    if (!workspace) { throw new WorkspaceError('WORKSPACE_MISSING', '工作区不存在。', 404); }
    const release = await this.lifecycle.retain(conversationId);

    try {
      if (!this.handles.has(workspace.id)) { await this.open(projectId, conversationId); }

      return release;
    } catch (error) {
      release();
      throw error;
    }
  }

  private async openRuntime(projectId: string, conversationId: string, providerName?: string): Promise<WorkspaceRecord> {
    const existing = this.find(projectId, conversationId);

    providerName ??= existing?.provider ?? this.defaultProvider;
    if (existing && existing.provider !== providerName) {
      throw new WorkspaceError('PROVIDER_CONFLICT', '此工作区已经绑定另一执行环境。', 409);
    }
    if (existing && this.runOwners.has(existing.id) && this.handles.has(existing.id)) {
      return existing;
    }
    const provider = this.providers.get(providerName);

    if (!provider) {
      throw new WorkspaceError('PROVIDER_UNAVAILABLE', '执行环境未配置。', 409);
    }
    const id = existing?.id ?? `workspace-${conversationId.replace(/^conversation-/, '')}`;
    const workspace = await provider.open({ projectId, workspaceId: id });
    const project = this.project(projectId);

    this.database.db.prepare('INSERT OR IGNORE INTO code_workspaces(id,project_id,conversation_id,provider,baseline_json,base_items_json,base_revision,epoch,root_path) VALUES(?,?,?,?,?,?,?,?,?)').run(id, projectId, conversationId, providerName, '{}', project.items_json, project.revision, project.epoch, workspace.rootPath);
    this.database.db.prepare('UPDATE code_workspaces SET root_path=? WHERE id=?').run(workspace.rootPath, id);
    const handle = await provider.ensureRuntime(workspace);
    const previousSandbox = this.database.db.prepare('SELECT external_id FROM code_workspace_sandboxes WHERE workspace_id=?').get(id) as { external_id: string } | undefined;
    const replaced = Boolean(workspace.externalId && previousSandbox && previousSandbox.external_id !== workspace.externalId);

    if ((replaced || workspace.created) && this.runOwners.has(id)) {
      await provider.stopRuntime(handle).catch(() => undefined);
      throw new WorkspaceError('SANDBOX_REPLACED', '执行环境已经重建，原任务结束。请发起新任务恢复已保存作品后继续。', 409);
    }
    if (replaced) {
      // A confirmed replacement cannot still be executing the old Run.
      this.database.db.prepare('DELETE FROM code_workspace_blocks WHERE workspace_id=?').run(id);
    }

    this.handles.set(id, handle);
    if (!this.runOwners.has(id)) {
      if (this.plugins) {
        await this.serializePluginFiles(async () => {
          if (!this.runOwners.has(id)) { await new WorkspaceClient(handle.connection).prepareAgent(this.formats.get(id) ?? 'AGENTS.md', this.workspacePlugins(projectId, this.plugins!.catalog().enabled), this.retainedTypes(projectId)); }
        });
      }
      await this.synchronize(projectId, conversationId, !existing || workspace.created || replaced).catch(error => {
        if (!(error instanceof WorkspaceError) || error.code !== 'FILE_CONFLICT') {
          throw error;
        }
      });
    }
    if (workspace.externalId) { this.database.db.prepare('INSERT OR REPLACE INTO code_workspace_sandboxes VALUES(?,?)').run(id, workspace.externalId); }
    await this.writeContext(projectId, conversationId);
    if (!this.connections.has(id)) {
      const unsubscribe = await this.canvases.subscribe(projectId, event => {
        if ((event as {
          type?: string;
        }).type === 'presence') {
          return;
        }
        void this.normalizeCopies(projectId).then(() => this.writeContext(projectId, conversationId)).catch(() => undefined);
      }, { presence: false });

      this.connections.set(id, unsubscribe);
    }

    this.monitor(projectId, conversationId, id);

    return { ...this.find(projectId, conversationId)!, recreated: workspace.created || replaced };
  }
  private monitor(projectId: string, conversationId: string, id: string): void {
    if (this.monitors.has(id) || this.closed) { return; }
    const controller = new AbortController();
    const task = (async () => {
      let attempted = '';
      let failures = 0;

      while (!controller.signal.aborted) {
        try {
          const client = new WorkspaceClient(this.connection(projectId, conversationId).connection);

          for await (const event of client.subscribe(controller.signal)) {
            failures = 0;
            const runId = this.runOwners.get(id);

            if (runId) {
              try { this.observeRunState(projectId, runId, event.state); } catch { /* A reporting failure must not block synchronization. */ }
              if (this.closingRuns.has(runId)) { continue; }
            }
            for (const work of event.state.works) {
              const candidate = work.generation;
              const attempt = `${event.instanceId}:${candidate?.id}:${event.state.validationId ?? 0}`;

              if (controller.signal.aborted || work.status !== 'ready' || !candidate || attempted.includes(attempt + ';')) { continue; }
              attempted += attempt + ';';
              if (attempted.length > 50000) { attempted = attempt + ';'; }
              try {
                const receipt = await this.enqueueAccept(projectId, conversationId, `auto-${randomUUID()}`, candidate, runId ?? null);

                if (!controller.signal.aborted) { await client.reportSynchronization({ workId: work.workId, generationId: candidate.id, status: 'saved', revision: receipt.revision }); }
              } catch (error) {
                if (!controller.signal.aborted) { await client.reportSynchronization({ workId: work.workId, generationId: candidate.id, status: 'conflict', message: error instanceof Error ? error.message : String(error) }); }
              }
            }
          }
        } catch {
          attempted = '';
          failures++;
          // Active runs finish through their executor. An idle workspace can
          // reopen on the next request; avoid rebuilding behind a running Agent.
        }
        if (!controller.signal.aborted) {
          await new Promise<void>(resolve => {
            const timer = setTimeout(resolve, Math.min(15_000, 1000 * 2 ** Math.min(failures, 4)));

            controller.signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
          });
        }
      }
    })();

    this.monitors.set(id, { controller, task });
  }
  /** Copy/paste and item.duplicate both arrive through the canvas document. */
  private normalizeCopies(projectId: string): Promise<void> {
    const pending = this.bindingTails.get(projectId);

    if (pending) {
 this.bindingDirty.add(projectId);

 return pending;
}
    const task = (async () => {
      const canvas = await this.canvases.get(projectId);

      for (const node of canvas?.items ?? []) {
        const workId = (node.extension?.artisWorkspace as { workId?: string } | undefined)?.workId;
        const row = this.workRows(projectId).find(row => row.work_id === workId && !row.deleted);

        if (!row) { continue; }
        const original = parseJSON<Generation>(row.generation_json);
        const binding = this.database.db.prepare('SELECT work_id FROM code_work_nodes WHERE project_id=? AND node_id=?').get(projectId, node.id!) as { work_id: string } | undefined;

        if (binding?.work_id === workId) { continue; }
        const nextId = `copy-${contentHash(String(node.id)).slice(0, 24)}`;

        if (this.workRows(projectId).some(row => row.work_id === nextId)) { continue; }
        const source = original.sources.find(file => file.path === `works/${workId}.tsx`)!;
        const declaration = parseDeclaration((await this.objects.read(source.hash)).toString('utf8'), workId!);
        const metadata = original.items[0].extension!.artisWorkspace as { source?: string; root?: string; sourceRoot?: string; poster?: string };
        const base = metadata.sourceRoot ?? metadata.root;
        const mapping = new Map<string, string>();

        for (const file of [...original.sources, ...original.resources]) {
          if (file.path === source.path || file.path.startsWith('references/')) { continue; }
          const relative = base && file.path.startsWith(base + '/') ? file.path.slice(base.length + 1) : file.path.replace(/^output\//, '');

          mapping.set(file.path, `output/${nextId}/${relative}`);
        }
        const props: Record<string, string> = { ...declaration.props, id: nextId };

        for (const field of ['src', 'poster']) { if (props[field]) { props[field] = mapping.get(props[field]) ?? props[field]; } }
        if (props.sourceRoot) {
          props.root = `output/${nextId}` + props.root.slice(props.sourceRoot.length);
          props.sourceRoot = `output/${nextId}`;
        } else if (props.root) { props.root = `output/${nextId}`; }
        const text = `export default <${declaration.kind} ${Object.entries(props).map(([key, value]) => `${key}={${JSON.stringify(value)}}`).join(' ')} />;\n`;
        const bytes = Buffer.from(text);
        const copiedSource = { path: `works/${nextId}.tsx`, hash: await this.objects.put(bytes), size: bytes.length };
        const next = clone(original);

        next.workId = nextId; next.baseHash = null; next.createdAt = new Date().toISOString();
        next.sources = [copiedSource, ...original.sources.filter(file => file.path !== source.path).map(file => ({ ...file, path: mapping.get(file.path) ?? file.path }))];
        next.resources = original.resources.map(file => ({ ...file, path: mapping.get(file.path) ?? file.path }));
        next.inputHash = contentHash(JSON.stringify(next.sources)); next.id = `g-${contentHash(JSON.stringify({ nextId, inputHash: next.inputHash })).slice(0, 32)}`;
        next.items = [clone(original.items[0])]; next.items[0].id = node.id!;
        const data = next.items[0].extension!.artisWorkspace as Record<string, unknown>;

        data.workId = nextId; data.source = props.src; data.poster = props.poster; data.root = props.root;
        if (props.sourceRoot) { data.sourceRoot = props.sourceRoot; }
        if (Array.isArray(data.files)) { data.files = (data.files as string[]).map(file => mapping.get(file) ?? file); }
        data.resources = next.resources;
        await this.canvases.updateWorkspace(projectId, current => {
          const found = current.find(item => item.id === node.id);

          if (!found || ((found.extension as Record<string, unknown> | undefined)?.artisWorkspace as { workId?: string } | undefined)?.workId !== workId) { return { items: current, persist() {} }; }
          const project = this.project(projectId);
          const files: FileMap = parseJSON(project.files_json);

          for (const file of next.sources) { files[file.path] = file; }
          const items: CanvasItem[] = parseJSON(project.items_json);

 items.push(next.items[0]);

          return { items: current.map(item => item.id === node.id ? { ...item, extension: { ...(item.extension as Record<string, unknown> | undefined), artisWorkspace: data } } : item), persist: () => {
            this.database.db.prepare('INSERT INTO code_works VALUES(?,?,?,?,0,1)').run(projectId, nextId, next.id, JSON.stringify(next));
            this.database.db.prepare('INSERT OR REPLACE INTO code_work_nodes VALUES(?,?,?)').run(projectId, node.id!, nextId);
            this.database.db.prepare('UPDATE code_projects SET revision=revision+1,files_json=?,items_json=? WHERE project_id=?').run(JSON.stringify(files), JSON.stringify(items), projectId);
          } };
        });
      }
      await this.synchronizeIdle(projectId);
    })();

    this.bindingTails.set(projectId, task);
    void task.finally(() => {
      this.bindingTails.delete(projectId);
      if (this.bindingDirty.delete(projectId) && !this.closed) { void this.normalizeCopies(projectId).catch(() => undefined); }
    }).catch(() => undefined);

    return task;
  }
  async presentWork(projectId: string, workId: string): Promise<void> {
    await this.canvases.updateWorkspace(projectId, current => {
      const row = this.workRows(projectId).find(row => row.work_id === workId && !row.deleted);

      if (!row) { throw new WorkspaceError('WORK_MISSING', '作品不存在。', 404); }
      const item = parseJSON<Generation>(row.generation_json).items[0];

      return { items: current.some(value => (value.extension as { artisWorkspace?: {workId?: string} } | undefined)?.artisWorkspace?.workId === workId) ? current : [...current, item], persist() {} };
    });
  }
  connection(projectId: string, conversationId: string): RuntimeHandle {
    const workspace = this.find(projectId, conversationId);
    const handle = workspace && this.handles.get(workspace.id);

    if (!handle) {
      throw new WorkspaceError('WORKSPACE_OFFLINE', '工作区未连接。', 409);
    }

    return handle;
  }
  async state(projectId: string, conversationId: string): Promise<unknown> {
    const workspace = this.find(projectId, conversationId);

    return { workspace, conflicts: workspace ? this.conflicts(workspace.id) : [], runtime: workspace && this.handles.has(workspace.id) ? await new WorkspaceClient(this.connection(projectId, conversationId).connection).state() : undefined };
  }
  private conflicts(workspaceId: string): WorkspaceConflict[] {
    return (this.database.db.prepare('SELECT conflict_json FROM code_conflicts WHERE workspace_id=?').all(workspaceId) as {
      conflict_json: string;
    }[]).map(row => parseJSON<WorkspaceConflict>(row.conflict_json));
  }
  projectCatalog(projectId: string) {
    return this.canvases.readWorkspace(projectId, items => this.catalog.read(projectId, items));
  }
  async writeContext(projectId: string, conversationId: string): Promise<void> {
    const canvas = await this.canvases.get(projectId);
    const project = this.project(projectId);
    const workspace = this.find(projectId, conversationId)!;
    const resources = this.catalog.inputs(projectId, parseJSON<FileMap>(project.files_json), canvas?.items ?? []).map(input => ({
      ...input, baseHash: workspace.baseline[input.path]?.hash, availableLocally: workspace.baseline[input.path]?.hash === input.hash,
    }));

    const claims = new Map<string, string[]>();

    for (const item of parseJSON<CanvasItem[]>(project.items_json)) {
      const metadata = item.extension?.artisWorkspace as { workId?: string } | undefined;

      if (metadata?.workId !== undefined) { claims.set(metadata.workId, outputClaims(metadata)); }
    }
    const bases = this.database.db.prepare('SELECT b.work_id AS workId,b.hash,w.deleted FROM code_work_bases b LEFT JOIN code_works w ON w.project_id=? AND w.work_id=b.work_id WHERE b.workspace_id=?')
      .all(projectId, workspace.id) as { workId: string; hash: string; deleted: number }[];
    const works = bases.map(row => ({ ...row, deleted: Boolean(row.deleted), outputClaims: claims.get(row.workId) }));

    await new WorkspaceClient(this.connection(projectId, conversationId).connection).updateContext({
      readOnly: true, projectId, projectRestoration: this.restoration(projectId), works,
      canvasVersion: canvas?.version, contentHash: canvas?.contentHash, projectRevision: project.revision, epoch: project.epoch,
      items: canvas?.items ?? [], resources, conflicts: this.conflicts(workspace.id),
    });
  }
  private workRows(projectId: string): CheckpointSnapshot['works'] {
    return this.database.db.prepare('SELECT * FROM code_works WHERE project_id=?').all(projectId) as CheckpointSnapshot['works'];
  }
  /** A restore can remove a work entirely, without the usual deletion generation. */
  private async reconcileRemovedWorks(
    workspace: WorkspaceRecord, client: WorkspaceClient, current: FileMap, baseline: FileMap,
    resolutions: Awaited<ReturnType<WorkspaceClient['resolutions']>>, revision: number, onlyWork?: string,
  ): Promise<WorkspaceConflict[]> {
    const db = this.database.db;
    const removed = db.prepare(`
      SELECT b.work_id, b.hash, b.files_json FROM code_work_bases b
      WHERE b.workspace_id=? AND NOT EXISTS (
        SELECT 1 FROM code_works w WHERE w.project_id=? AND w.work_id=b.work_id
      )
    `).all(workspace.id, workspace.projectId) as { work_id: string; hash: string; files_json: string }[];
    const conflicts: WorkspaceConflict[] = [];

    for (const work of removed) {
      if (onlyWork !== undefined && onlyWork !== work.work_id) { continue; }
      const files = Object.values(parseJSON<FileMap>(work.files_json))
        .filter(file => !file.path.startsWith('references/') && !Object.hasOwn(current, file.path));
      const clean: SourceFile[] = [];
      let preserve = false;
      let blocked = false;

      // Inspect the whole work before deleting anything. A modified source still
      // needs its declaration and unchanged dependencies to be a usable draft.
      for (const file of files) {
        db.prepare('DELETE FROM code_conflicts WHERE workspace_id=? AND path=?').run(workspace.id, file.path);
        const { hash } = await client.fingerprint(file.path);

        if (hash === null) { continue; }
        if (hash === file.hash) {
          clean.push(file);
          continue;
        }
        preserve = true;
        if (resolutions.some(r => r.path === file.path && r.acceptedHash === null && r.draftHash === hash)) { continue; }
        const conflict = { path: file.path, acceptedHash: null, revision };

        blocked = true;
        conflicts.push(conflict);
        db.prepare('INSERT OR REPLACE INTO code_conflicts VALUES(?,?,?)').run(workspace.id, file.path, JSON.stringify(conflict));
      }
      if (blocked) { continue; }
      if (!preserve) {
        // The runtime checks each hash again under its write lock (max 200 files).
        for (let offset = 0; offset < clean.length; offset += 200) {
          await client.applyFiles(clean.slice(offset, offset + 200).map(file => ({
            path: file.path, expectedHash: file.hash, content: null,
          })));
        }
      }
      for (const file of files) { delete baseline[file.path]; }
      db.prepare('DELETE FROM code_work_bases WHERE workspace_id=? AND work_id=? AND hash=?').run(workspace.id, work.work_id, work.hash);
    }

    return conflicts;
  }
  async synchronize(projectId: string, conversationId: string, initial = false, onlyWork?: string): Promise<void> {
    const workspace = this.find(projectId, conversationId);

    if (!workspace) { throw new WorkspaceError('WORKSPACE_MISSING', '工作区不存在。', 404); }
    // A canvas notification and an explicit pull can arrive together after a restore.
    // Read the baseline inside the queue, after the previous writer has finished.
    const tail = this.syncTails.get(workspace.id) ?? Promise.resolve();
    const task = tail.catch(() => undefined).then(() => this.syncFiles(projectId, conversationId, initial, onlyWork));

    this.syncTails.set(workspace.id, task);
    try { await task; } finally {
      if (this.syncTails.get(workspace.id) === task) { this.syncTails.delete(workspace.id); }
    }
  }
  private async syncFiles(projectId: string, conversationId: string, initial: boolean, onlyWork?: string): Promise<void> {
    const workspace = this.find(projectId, conversationId);

    if (!workspace) { throw new WorkspaceError('WORKSPACE_MISSING', '工作区不存在。', 404); }
    const project = this.project(projectId);
    const current: FileMap = parseJSON(project.files_json);
    const baseline = { ...workspace.baseline };

    // A replacement directory has no delivered bytes, even if SQLite remembers the old one.
    if (initial) {
      for (const name of Object.keys(baseline)) {
        if (name.startsWith('references/')) { delete baseline[name]; }
      }
    }
    const client = new WorkspaceClient(this.connection(projectId, conversationId).connection);
    const resolutions = await client.resolutions();

    if (onlyWork === undefined) { this.database.db.prepare('DELETE FROM code_conflicts WHERE workspace_id=?').run(workspace.id); }
    const conflicts = await this.reconcileRemovedWorks(workspace, client, current, baseline, resolutions, project.revision, onlyWork);

    for (const row of this.workRows(projectId).filter(row => onlyWork === undefined || row.work_id === onlyWork)) {
      const base = this.database.db.prepare('SELECT hash,files_json FROM code_work_bases WHERE workspace_id=? AND work_id=?').get(workspace.id, row.work_id) as { hash: string; files_json: string } | undefined;

      if (!initial && base?.hash === row.hash) { continue; }
      const generation = parseJSON<Generation>(row.generation_json);
      const before: FileMap = base ? parseJSON(base.files_json) : {};
      const next: FileMap = row.deleted ? {} : Object.fromEntries(generation.sources.map(file => [file.path, file]));
      const web = webProject(row.work_id, generation.items[0]?.extension?.artisWorkspace);
      const stamp = web ? receiptPath(web) : undefined;
      const localBuild = stamp === undefined ? null : (await client.fingerprint(stamp)).hash;
      // A locally rebuilt page and its receipt are one unit. Pulling even a new
      // hashed asset from the other build would invalidate the local receipt.
      const keepBuild = stamp !== undefined && localBuild !== null && localBuild !== before[stamp]?.hash && localBuild !== next[stamp]?.hash;
      let blocked = false;

      for (const name of new Set([...Object.keys(before), ...Object.keys(next)])) {
        if (name.startsWith('references/') && !next[name]) { continue; }
        this.database.db.prepare('DELETE FROM code_conflicts WHERE workspace_id=? AND path=?').run(workspace.id, name);
        if (!initial && before[name]?.hash === next[name]?.hash &&
          (!name.startsWith('references/') || baseline[name]?.hash === next[name]?.hash)) { continue; }
        if (keepBuild && web !== undefined && (name === stamp || name.startsWith(web.root + '/'))) {
          if (Object.hasOwn(next, name)) { baseline[name] = next[name]; } else { delete baseline[name]; }
          continue;
        }
        const fingerprint = await client.fingerprint(name);
        const resolution = resolutions.find(value => value.path === name && value.acceptedHash === (next[name]?.hash ?? null) && value.draftHash === fingerprint.hash);

        try {
          if (!resolution) {
            if (next[name]) {
              const expectedHash = initial && fingerprint.hash === null ? null : before[name]?.hash ?? null;

              if (fingerprint.hash !== next[name].hash) {
                await this.transfer(client, next[name], expectedHash);
              }
            } else if (fingerprint.hash !== null) { await client.applyFiles([{ path: name, expectedHash: before[name].hash, content: null }]); }
          }
          if (next[name]) { baseline[name] = next[name]; } else { delete baseline[name]; }
        } catch (error) {
          if (!(error instanceof WorkspaceError) || error.code !== 'FILE_CONFLICT') { throw error; }
          blocked = true;
          const conflict: WorkspaceConflict = { path: name, acceptedHash: next[name]?.hash ?? null, revision: project.revision };

          if (next[name]) { await client.putUpstream(project.revision, name, await this.objects.read(next[name].hash)); conflict.upstreamPath = `.artis/upstream/${project.revision}/${name}`; }
          conflicts.push(conflict);
          this.database.db.prepare('INSERT OR REPLACE INTO code_conflicts VALUES(?,?,?)').run(workspace.id, name, JSON.stringify(conflict));
        }
      }
      if (!blocked) { this.database.db.prepare('INSERT OR REPLACE INTO code_work_bases VALUES(?,?,?,?)').run(workspace.id, row.work_id, row.hash, JSON.stringify(next)); }
    }
    if (onlyWork === undefined) {
      // Inputs enter the workspace via explicit delivery or a saved work's dependencies.
      // On restore or removal only prune previously delivered, unchanged copies.
      for (const [name, file] of Object.entries(baseline)) {
        if (!name.startsWith('references/') || current[name]) { continue; }
        try {
          await client.applyFiles([{ path: name, expectedHash: file.hash, content: null }]);
          delete baseline[name];
        } catch (error) {
          if (!(error instanceof WorkspaceError) || error.code !== 'FILE_CONFLICT') { throw error; }
        }
      }
    }
    this.database.db.prepare('UPDATE code_workspaces SET baseline_json=?,base_items_json=?,base_revision=?,epoch=? WHERE id=?').run(JSON.stringify(baseline), project.items_json, project.revision, project.epoch, workspace.id);
    await this.writeContext(projectId, conversationId);
    if (conflicts.length && onlyWork !== undefined) { throw new WorkspaceError('FILE_CONFLICT', '草稿已保留，请合并只读上游副本后使用CLI resolve：' + conflicts.map(value => value.path).join(', '), 409); }
  }
  accept(projectId: string, conversationId: string, submissionId: string): Promise<WorkspaceReceipt> {
    return this.enqueueAccept(projectId, conversationId, submissionId);
  }
  private enqueueAccept(projectId: string, conversationId: string, submissionId: string, candidate?: Generation, expectedRunId?: string | null): Promise<WorkspaceReceipt> {
    const workspace = this.find(projectId, conversationId);
    const runId = workspace && this.runOwners.get(workspace.id);

    if (expectedRunId !== undefined && expectedRunId !== (runId ?? null)) { return Promise.reject(new WorkspaceError('RUN_CLOSED', '作品事件不属于当前运行任务。', 409)); }
    if (runId && this.closingRuns.has(runId)) { return Promise.reject(new WorkspaceError('RUN_CLOSED', '任务正在结束，不接受新的保存请求。', 409)); }
    const result = (this.acceptTails.get(projectId) ?? Promise.resolve()).catch(() => undefined)
      .then(() => {
        if (runId && (!this.runInputs.has(runId) || this.runOwners.get(workspace.id) !== runId)) { throw new WorkspaceError('RUN_CLOSED', '运行任务已结束。', 409); }

        return this.acceptCandidate(projectId, conversationId, submissionId, candidate, undefined, undefined, undefined, runId);
      })
      .catch(error => { if (candidate) { this.recordRunFailure(runId, candidate, error); } throw error; });

    if (runId) {
      const pending = this.runAccepts.get(runId) ?? new Set<Promise<unknown>>();

      pending.add(result);
      this.runAccepts.set(runId, pending);
      void result.finally(() => pending.delete(result)).catch(() => undefined);
    }

    this.acceptTails.set(projectId, result);
    void result.finally(() => { if (this.acceptTails.get(projectId) === result) { this.acceptTails.delete(projectId); } }).catch(() => undefined);

    return result;
  }
  /** Import trusted plugin output through the regular compiler and project transaction. */
  async importDocument(projectId: string, workId: string, files: Record<string, string>) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(workId)) { throw new Error('Invalid document id.'); }
    const root = await mkdtemp(path.join(this.dataDirectory, 'import-'));

    try {
      for (const [name, body] of Object.entries(files)) {
        if (name !== `works/${workId}.tsx` && (!name.startsWith(`output/${workId}/`) ||
          name.split('/').some(segment => !segment || segment.startsWith('.') || segment.includes('\\')))) {
          throw new Error('Invalid document source path.');
        }
        await mkdir(path.dirname(path.join(root, name)), { recursive: true });
        await writeFile(path.join(root, name), body);
      }
      await mkdir(path.join(root, '.artis/plugins'), { recursive: true });
      await writeFile(path.join(root, '.artis/plugins/catalog.json'), JSON.stringify(this.plugins?.catalog().enabled ?? []));
      const { generation, directory } = await compileWork(root, 'import', workId);

      if (generation.items[0].type !== 'card') { throw new Error('Expected a document card.'); }
      for (const file of generation.sources) {
        const hash = await this.objects.put(await readFile(path.join(directory, 'files', file.path)));

        if (hash !== file.hash) { throw new Error('Document changed during import.'); }
      }
      await this.commitGeneration(projectId, generation, this.project(projectId).epoch, 'import-' + randomUUID());
      const item = (await this.canvases.get(projectId))!.items.find(node => node.id === generation.items[0].id) as SharedCanvasItem;

      return { cardType: String(item.property.cardType), extension: item.extension as Record<string, unknown> };
    } finally { await rm(root, { recursive: true, force: true }); }
  }

  private async commitGeneration(
    projectId: string, generation: Generation, epoch: number, submissionId: string,
    beforeGeneration?: Generation, onCommit?: (receipt: WorkspaceReceipt) => void,
  ): Promise<WorkspaceReceipt> {
    const projectFiles = webProject(generation.workId, generation.items[0]?.extension?.artisWorkspace);
    const item = generation.items[0] && clone(generation.items[0]);

    if (item && beforeGeneration?.items[0]) { item.id = beforeGeneration.items[0].id; }
    if (item) {
      const metadata = item.extension!.artisWorkspace as Record<string, unknown>;

      metadata.workId = generation.workId; metadata.resources = generation.resources; metadata.generationId = generation.id;
    }
    let receipt!: WorkspaceReceipt;

    await this.canvases.updateWorkspace(projectId, current => {
      const project = this.project(projectId);

      if (item) { (item.extension!.artisWorkspace as Record<string, unknown>).revision = project.revision + 1; }

      if (project.epoch !== epoch) { throw new WorkspaceError('PROJECT_RESTORED', '项目已恢复。', 409); }
      const actual = this.workRows(projectId).find(value => value.work_id === generation.workId);

      if ((actual?.hash ?? null) !== generation.baseHash) { throw new WorkspaceError('SOURCE_CONFLICT', '作品基线变化。', 409); }
      const files: FileMap = parseJSON(project.files_json);
      const oldFiles = beforeGeneration?.sources ?? [];

      for (const other of this.workRows(projectId).filter(value => !value.deleted && value.work_id !== generation.workId)) {
        const saved = parseJSON<Generation>(other.generation_json);
        const reserved = webProject(saved.workId, saved.items[0]?.extension?.artisWorkspace)?.sourceRoot;
        const paths = new Set(saved.sources.filter(file => !file.path.startsWith('references/')).map(file => file.path));

        if (generation.sources.some(file => paths.has(file.path) || (reserved && file.path.startsWith(reserved + '/'))) ||
          (projectFiles && saved.sources.some(file => file.path.startsWith(projectFiles.sourceRoot + '/')))) { throw new WorkspaceError('FILE_OWNERSHIP_CONFLICT', '不同作品不能共写同一路径，请使用独立输出目录。', 409); }
      }
      for (const file of oldFiles) { if (!file.path.startsWith('references/')) { delete files[file.path]; } }
      for (const file of generation.sources) {
        if (file.path.startsWith('references/') && files[file.path]?.hash !== file.hash) { throw new WorkspaceError('REFERENCE_IMMUTABLE', '输入素材不可就地改写，请生成新的output文件。', 409); }
        files[file.path] = file;
      }
      const linked = (value: CanvasItem) => (value.extension?.artisWorkspace as { workId?: string } | undefined)?.workId === generation.workId;
      const previous = parseJSON<CanvasItem[]>(project.items_json).find(linked);
      let projection = current.map(value => clone(value)) as CanvasItem[];

      if (generation.operation === 'delete') { projection = projection.filter(value => !linked(value)); } else if (item) {
        projection = projection.map(value => {
          if (!linked(value)) { return value; }
          // Geometry, hierarchy, alias and playback preferences belong to the canvas.
          const next = clone(value);

          for (const field of ['image', 'video', 'poster', 'text', 'cardType']) { if (item.property[field] === undefined) { delete next.property[field]; } else { next.property[field] = item.property[field]; } }
          next.type = item.type; next.duration = item.duration;
          next.extension = { ...next.extension, artisWorkspace: clone(item.extension!.artisWorkspace) };
          if (!previous || next.name === previous.name) { next.name = item.name; }

          return next;
        });
        if (!actual || actual.deleted) {
          if (current.some(value => value.id === item.id)) { throw new WorkspaceError('IDENTITY_CONFLICT', '默认节点id已被其它内容使用。', 409); }
          const created = clone(item);

          created.property.position = [240 + current.length % 3 * 528, 160 + Math.floor(current.length / 3) * 368];
          projection.push(created);
        }
      }
      const items = parseJSON<CanvasItem[]>(project.items_json).filter(value => !linked(value));

      if (item) { items.push(item); }
      receipt = { submissionId, revision: project.revision + 1, generationId: generation.id, itemIds: item ? [item.id] : [] };

      return { items: projection, persist: () => {
        this.database.db.prepare('UPDATE code_projects SET revision=?,files_json=?,items_json=? WHERE project_id=?').run(receipt.revision, JSON.stringify(files), JSON.stringify(items), projectId);
        this.database.db.prepare('INSERT INTO code_revisions VALUES(?,?,?,?,?,?)').run(projectId, receipt.revision, JSON.stringify(files), JSON.stringify(items), project.hidden_json, new Date().toISOString());
        this.database.db.prepare('INSERT OR REPLACE INTO code_works VALUES(?,?,?,?,?,?)').run(projectId, generation.workId, generation.id, JSON.stringify({ ...generation, items: item ? [item] : [] }), Number(generation.operation === 'delete'), 1);
        if (item && (!actual || actual.deleted)) { this.database.db.prepare('INSERT OR REPLACE INTO code_work_nodes VALUES(?,?,?)').run(projectId, item.id, generation.workId); }
        for (const resource of generation.resources) { this.database.db.prepare('INSERT OR IGNORE INTO code_resources VALUES(?,?,?,?)').run(projectId, resource.hash, resource.mediaType, resource.size); }
        onCommit?.(receipt);
      } };
    });

    return receipt;
  }

  private async acceptCandidate(projectId: string, conversationId: string, submissionId: string, candidate?: Generation, sourceClient?: WorkspaceClient, sourceEpoch?: number, batch?: { previous: Promise<void>; committed: () => void }, reportingRunId?: string): Promise<WorkspaceReceipt> {
    const workspace = this.find(projectId, conversationId);

    if (!workspace) { throw new WorkspaceError('WORKSPACE_MISSING', '工作区不存在。', 404); }
    if (this.closed || this.database.db.prepare('SELECT workspace_id FROM code_workspace_blocks WHERE workspace_id=?').get(workspace.id)) { throw new WorkspaceError('WORKSPACE_BLOCKED', '工作区被阻塞。', 409); }
    const owner = this.runOwners.get(workspace.id);
    const epoch = sourceClient ? sourceEpoch : owner ? this.runEpochs.get(owner) : workspace.epoch;

    if (epoch !== this.project(projectId).epoch) { throw new WorkspaceError('PROJECT_RESTORED', '项目已恢复，请保留草稿并重新同步。', 409); }
    const client = sourceClient ?? new WorkspaceClient(this.connection(projectId, conversationId).connection);

    if (!candidate) {
      await this.synchronize(projectId, conversationId);
      const state = await client.check();

      if (reportingRunId) {
        try { this.observeRunState(projectId, reportingRunId, state); } catch { /* Keep validation independent of reporting. */ }
      }
      const initial = owner ? this.runInputs.get(owner) : undefined;
      const failures: string[] = [];
      let receipt: WorkspaceReceipt = { submissionId, revision: this.project(projectId).revision, generationId: '', itemIds: [] };

      const candidates: Generation[] = [];

      for (const work of state.works) {
        if (initial?.get(work.workId) === (work.inputHash ?? '')) { continue; }
        if (work.status !== 'ready' || !work.generation) {
          if (!initial || initial.get(work.workId) !== (work.inputHash ?? '')) { failures.push(...work.diagnostics.map(value => value.message)); }
          continue;
        }
        candidates.push(work.generation);
      }
      // Bound simultaneous transfers. Recheck each candidate at its turn, so a
      // slow transfer cannot reorder revisions or overwrite a newer edit.
      let changed = false;
      const width = 4;

      for (let offset = 0; offset < candidates.length; offset += width) {
        let preceding = Promise.resolve();
        const pending = candidates.slice(offset, offset + width).map(generation => {
          const previous = preceding;
          const gate = Promise.withResolvers<void>();

          preceding = previous.then(() => gate.promise);

          return this.acceptCandidate(projectId, conversationId, `${submissionId}:${generation.workId}`, generation, undefined, undefined, {
            previous, committed: () => { changed = true; gate.resolve(); },
          }, reportingRunId).catch(error => { this.recordRunFailure(reportingRunId, generation, error); throw error; }).finally(() => gate.resolve());
        });

        for (const result of await Promise.allSettled(pending)) {
          if (result.status === 'fulfilled') { receipt = result.value; } else { failures.push(result.reason instanceof Error ? result.reason.message : String(result.reason)); }
        }
      }
      if (changed) {
        await this.writeContext(projectId, conversationId);
        await this.synchronizeIdle(projectId, conversationId);
      }
      if (state.diagnostics.length) { failures.push(...state.diagnostics.map(value => value.message)); }
      if (failures.length) { throw new WorkspaceError('VALIDATION_FAILED', failures.join('\n')); }

      return receipt;
    }
    const checked = await client.verify(candidate.id);
    const generation = checked.generation;

    if (generation?.protocolVersion !== WORKSPACE_PROTOCOL_VERSION) {
      throw new WorkspaceError('WORKSPACE_VERSION_MISMATCH', '作品清单的工作区协议版本不匹配，请重新检查作品。', 409);
    }

    if (generation.id !== candidate.id || generation.workspaceId !== workspace.id || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(generation.workId)) { throw new WorkspaceError('GENERATION_INVALID', '作品候选身份无效。'); }
    if (!['upsert', 'delete'].includes(generation.operation) || !/^g-[a-f0-9]{32}$/.test(generation.id)) { throw new WorkspaceError('GENERATION_INVALID', '作品操作无效。'); }
    if (generation.operation === 'delete' && (generation.items.length || generation.sources.length || generation.resources.length)) { throw new WorkspaceError('GENERATION_INVALID', '删除候选不能带内容。'); }
    if (generation.operation === 'upsert') { validateItems(generation.items); if (generation.items.length !== 1) { throw new WorkspaceError('GENERATION_INVALID', '每次只接受一件作品。'); } }
    const projectFiles = webProject(generation.workId, generation.items[0]?.extension?.artisWorkspace);

    if (projectFiles) { validateProjectFiles(generation, projectFiles); }
    const release = await client.retainGeneration(generation.id);

    try {
      const fingerprint = contentHash(JSON.stringify({ workspaceId: workspace.id, workId: generation.workId, operation: generation.operation, inputHash: generation.inputHash }));
      const prior = this.database.db.prepare('SELECT project_id,fingerprint,receipt_json FROM code_submissions WHERE id=?').get(submissionId) as { project_id: string; fingerprint: string; receipt_json: string } | undefined;

      if (prior) {
        if (prior.project_id !== projectId || prior.fingerprint !== fingerprint) { throw new WorkspaceError('SUBMISSION_CONFLICT', '回执id已被其它候选使用。', 409); }

        const receipt = parseJSON<WorkspaceReceipt>(prior.receipt_json);

        this.recordRunSave(reportingRunId, generation, receipt);

        return receipt;
      }
      const row = this.workRows(projectId).find(row => row.work_id === generation.workId);
      const beforeGeneration = row ? parseJSON<Generation>(row.generation_json) : undefined;
      const sameInput = row && row.deleted === Number(generation.operation === 'delete') && beforeGeneration?.inputHash === generation.inputHash;

      if (sameInput) {
        const receipt = { submissionId, revision: this.project(projectId).revision, generationId: generation.id, itemIds: beforeGeneration?.items.map(item => item.id) ?? [] };

        this.recordRunSave(reportingRunId, generation, receipt);

        return receipt;
      }
      if ((row?.hash ?? null) !== generation.baseHash) { throw new WorkspaceError('SOURCE_CONFLICT', '作品已有新版，请获取上游并合并：' + generation.workId, 409); }
      for (const file of [...generation.sources, ...generation.resources]) {
        if (!/^[a-f0-9]{64}$/.test(file.hash) || !Number.isSafeInteger(file.size) || file.size < 0 || file.size > 512 * 1024 * 1024 || !file.path || /[\\\0]/.test(file.path) || file.path.startsWith('/') || file.path.split('/').some(part => !part || part === '.' || part === '..')) { throw new WorkspaceError('GENERATION_INVALID', '文件清单无效。'); }
      }
      const unique = new Map([...generation.sources, ...generation.resources].map(file => [file.hash, file]));

      if (unique.size > 1024 || [...unique.values()].reduce((sum, file) => sum + file.size, 0) > 1024 * 1024 * 1024) { throw new WorkspaceError('GENERATION_LIMIT', '作品超过资源限制。'); }
      if (generation.operation === 'upsert' && (generation.sources.filter(file => file.path === `works/${generation.workId}.tsx`).length !== 1 || generation.sources.some(file => !/^(?:output|references)\//.test(file.path) && file.path !== `works/${generation.workId}.tsx`))) { throw new WorkspaceError('GENERATION_INVALID', '作品源码归属无效。'); }
      for (const file of unique.values()) { if (!await this.objects.contains(file.hash, file.size)) { await this.objects.putStream(await client.streamFile(generation, file.path), file.hash, file.size); } }
      if (generation.operation === 'upsert') {
        const declaration = generation.sources.find(file => file.path === `works/${generation.workId}.tsx`)!;
        const { props } = parseDeclaration((await this.objects.read(declaration.hash)).toString('utf8'), generation.workId);

        if (props.sourceRoot !== projectFiles?.sourceRoot || (projectFiles && (props.root !== projectFiles.root || props.src !== projectFiles.source))) {
          throw new WorkspaceError('GENERATION_INVALID', '工程声明和作品清单不一致。');
        }
      }
      for (const item of generation.items) {
        const metadata = item.extension?.artisWorkspace as { kind?: string; viewType?: string; source: string } | undefined;

        if (metadata?.viewType === undefined) { continue; }
        const source = generation.resources.find(file => file.path === metadata.source);

        if (metadata.kind !== 'document' || !source || !metadata.viewType) { throw new WorkspaceError('PLUGIN_INVALID', '插件作品缺少入口或类型。'); }
        await checkDocumentView(this.plugins?.entries(reportingRunId).map(entry => entry.manifest) ?? [], metadata.viewType, metadata.source, generation.resources, () => this.objects.read(source.hash));
      }
      await batch?.previous;
      await client.verify(generation.id);
      const receipt = await this.commitGeneration(projectId, generation, epoch, submissionId, beforeGeneration, receipt => {
        if (!sourceClient) { this.database.db.prepare('INSERT OR REPLACE INTO code_work_bases VALUES(?,?,?,?)').run(workspace.id, generation.workId, generation.id, JSON.stringify(Object.fromEntries(generation.sources.map(file => [file.path, file])))); }
        this.database.db.prepare('INSERT INTO code_submissions VALUES(?,?,?,?)').run(submissionId, projectId, fingerprint, JSON.stringify(receipt));
        // Same SQLite transaction: a crash/rollback cannot leave a saved result without its work.
        this.recordRunSave(reportingRunId, generation, receipt);
      });

      if (batch) { batch.committed(); } else {
        // Editor submissions use a temporary client. The conversation runtime may still be offline after a restart.
        if (!sourceClient) { await this.writeContext(projectId, conversationId); }
        await this.synchronizeIdle(projectId, sourceClient ? undefined : conversationId);
      }

      return receipt;
    } catch (error) {
      if (error instanceof WorkspaceError && ['SOURCE_CONFLICT', 'FILE_OWNERSHIP_CONFLICT', 'REFERENCE_IMMUTABLE', 'IDENTITY_CONFLICT'].includes(error.code)) {
        await client.reportSynchronization({ workId: generation.workId, generationId: generation.id, status: 'conflict', message: error.message }).catch(() => undefined);
      }
      throw error;
    } finally { await release(); }
  }
  async document(projectId: string, itemId: string): Promise<ProjectDocument> {
    const canvas = await this.canvases.get(projectId);
    const item = canvas?.items.find(item => item.id === itemId);
    const document = item && describeDocument(item);

    if (!document) { throw new WorkspaceError('DOCUMENT_MISSING', '找不到已保存的文档。', 404); }
    if (document.files.length > 1024 || document.files.reduce((total, file) => total + file.size, 0) > 1024 * 1024 * 1024) {
      throw new WorkspaceError('DOCUMENT_INVALID', '文档资源清单无效。');
    }
    for (const file of document.files) {
      if (!/^(output|references)\//.test(file.path)) { throw new WorkspaceError('DOCUMENT_INVALID', '文档资源路径无效。'); }
      const resource = this.resource(projectId, file.sha256);

      if (resource.size !== file.size || resource.mediaType !== file.mediaType) { throw new WorkspaceError('DOCUMENT_INVALID', '文档资源与正式项目不一致。'); }
    }

    return document;
  }

  async documentSnapshot(projectId: string, itemId: string, expected: CreateDocumentPreviewRequest): Promise<DocumentSnapshot> {
    const document = await this.document(projectId, itemId);

    if (document.mediaType !== 'text/html') { throw new WorkspaceError('DOCUMENT_MISSING', '找不到已保存的 HTML 作品。', 404); }
    const comparePath = (a: { path: string }, b: { path: string }): number => a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
    const files = document.files.map(({ path, sha256, size, mediaType }) => ({ path, hash: sha256, size, mediaType })).sort(comparePath);
    const requested = [...expected.files].sort(comparePath);

    if (expected.entry !== document.entry || canonicalSerialize(requested) !== canonicalSerialize(files.map(file => ({ path: file.path, hash: file.hash })))) { throw new WorkspaceError('DOCUMENT_STALE', '作品已有新版本，请等待画布同步后重新打开。', 409); }

    return { projectId, entry: document.entry, files };
  }

  resource(projectId: string, hash: string): Resource {
    const row = this.database.db.prepare('SELECT * FROM code_resources WHERE project_id=? AND hash=?').get(projectId, hash) as {
      media_type: string;
      size: number;
    } | undefined;

    if (!row) {
      throw new WorkspaceError('RESOURCE_MISSING', '资源不属于当前项目。', 404);
    }

    return { path: this.objects.file(hash), hash, mediaType: row.media_type, size: row.size };
  }
  async documentSources(projectId: string, itemId: string): Promise<DocumentSources> {
    const epoch = this.project(projectId).epoch;
    const binding = this.database.db.prepare('SELECT work_id FROM code_work_nodes WHERE project_id=? AND node_id=?').get(projectId, itemId) as { work_id: string } | undefined;
    const row = binding && this.workRows(projectId).find(value => value.work_id === binding.work_id && !value.deleted);

    if (row && webProject(row.work_id, parseJSON<Generation>(row.generation_json).items[0]?.extension?.artisWorkspace)) {
      throw new WorkspaceError('EDIT_UNSUPPORTED', '请修改工程源码并重新构建，无法直接编辑生成的页面。', 409);
    }
    const { documentId, revision, contentHash, entry, files } = await this.document(projectId, itemId);
    const editable = files.filter(file => isEditableDocumentSource(file.path));

    if (!editable.length || editable.reduce((size, file) => size + file.size, 0) > 16 * 1024 * 1024) {
      throw new WorkspaceError('EDIT_UNSUPPORTED', '作品没有可编辑的文本源文件，或源文件总大小超过 16 MiB。');
    }

    return { documentId, revision, contentHash, entry, epoch, files: await Promise.all(editable.map(async ({ path, sha256 }) => ({
      path, sha256, text: (await this.objects.read(sha256)).toString('utf8'),
    }))) };
  }

  async editDocument(projectId: string, itemId: string, request: DocumentEditRequest): Promise<{ revision: number }> {
    const submissionId = 'edit-' + contentHash(canonicalSerialize({ projectId, itemId, request }));
    const prior = this.database.db.prepare('SELECT receipt_json FROM code_submissions WHERE id=? AND project_id=?').get(submissionId, projectId) as { receipt_json: string } | undefined;

    if (prior && request.epoch === this.project(projectId).epoch) { return { revision: parseJSON<WorkspaceReceipt>(prior.receipt_json).revision }; }
    const snapshot = await this.documentSources(projectId, itemId);
    const replacements = documentReplacements(snapshot, request);
    const node = (await this.canvases.get(projectId))?.items.find(item => item.id === itemId);
    const workId = (node?.extension as { artisWorkspace?: { workId?: string } } | undefined)?.artisWorkspace?.workId;
    const row = this.workRows(projectId).find(row => row.work_id === workId && !row.deleted);
    const generation = row && parseJSON<Generation>(row.generation_json);
    const current = node && describeDocument(node);

    if (!row || !generation || current?.revision !== snapshot.revision || current.contentHash !== snapshot.contentHash ||
      [...replacements.keys()].some(name => !generation.sources.some(source =>
        source.path === name && source.hash === snapshot.files.find(file => file.path === name)?.sha256))) {
      throw new WorkspaceError('FILE_CONFLICT', '作品已有新版，请重新读取。', 409);
    }
    const metadata = generation.items[0]?.extension?.artisWorkspace as { viewType?: string } | undefined;
    const plugins = this.plugins?.catalog().enabled ?? [];

    if (metadata?.viewType && !plugins.some(plugin => plugin.views.some(view => view.type === metadata.viewType))) {
      throw new WorkspaceError('PLUGIN_UNAVAILABLE', '请重新启用该插件再保存。', 409);
    }

    const conversation = this.database.db.prepare('SELECT conversation_id FROM code_workspaces WHERE project_id=? LIMIT 1').get(projectId) as { conversation_id: string } | undefined;

    if (!conversation) { throw new WorkspaceError('WORKSPACE_MISSING', '先打开工作区。'); }
    const sourceEpoch = snapshot.epoch;
    const directory = path.join(this.dataDirectory, 'tmp');

    await mkdir(directory, { recursive: true });
    const root = await mkdtemp(path.join(directory, 'work-edit-'));
    const { scaffoldWorkspace, startWorkspaceRuntime } = await import('@galacean/artis-workspace/node');

    await scaffoldWorkspace(root);
    const runtime = await startWorkspaceRuntime({ root, workspaceId: this.find(projectId, conversation.conversation_id)!.id });

    try {
      const client = new WorkspaceClient({ baseUrl: runtime.url, token: runtime.token, resourceToken: runtime.resourceToken });

      await client.prepareAgent('AGENTS.md', plugins, this.retainedTypes(projectId));
      await client.updateContext({ works: [{ workId, hash: row.hash, deleted: false }] });
      for (const source of generation.sources) { await client.putFile(source.path, null, replacements.has(source.path) ? Buffer.from(replacements.get(source.path)!) : await this.objects.read(source.hash)); }
      const state = await client.check(); const work = state.works.find(work => work.workId === workId);

      if (work?.status !== 'ready' || !work.generation) { throw new WorkspaceError('VALIDATION_FAILED', work?.diagnostics.map(value => value.message).join('\n') ?? '源文件检查失败。'); }
      const result = (this.acceptTails.get(projectId) ?? Promise.resolve()).catch(() => undefined).then(() => this.acceptCandidate(projectId, conversation.conversation_id, submissionId, work.generation, client, sourceEpoch));

      this.acceptTails.set(projectId, result);
      void result.finally(() => { if (this.acceptTails.get(projectId) === result) { this.acceptTails.delete(projectId); } }).catch(() => undefined);
      const receipt = await result;

      return { revision: receipt.revision };
    } finally { await runtime.close(); await rm(root, { recursive: true, force: true }); }
  }
  /** Update clean idle copies; conflicting drafts keep their old baseline. */
  private async synchronizeIdle(projectId: string, exceptConversationId?: string): Promise<void> {
    for (const workspace of this.database.db.prepare('SELECT conversation_id FROM code_workspaces WHERE project_id=?').all(projectId) as {
      conversation_id: string;
    }[]) {
      if (workspace.conversation_id === exceptConversationId) { continue; }
      const record = this.find(projectId, workspace.conversation_id)!;

      if (!this.handles.has(record.id) || this.runOwners.has(record.id)) {
        continue;
      }
      await this.synchronize(projectId, workspace.conversation_id).catch(() => undefined);
    }
  }
  private snapshot(projectId: string, canvas: SharedCanvasItem[]): CheckpointSnapshot {
    const project = this.project(projectId);

    return {
      pluginSettings: this.plugins?.settings.snapshot(projectId) ?? [],
      files: parseJSON(project.files_json),
      items: parseJSON(project.items_json),
      hidden: parseJSON(project.hidden_json),
      works: this.workRows(projectId),
      bindings: this.database.db.prepare('SELECT * FROM code_work_nodes WHERE project_id=?').all(projectId) as CheckpointSnapshot['bindings'],
      canvas,
    };
  }
  checkpoint(projectId: string, name: unknown): Promise<Checkpoint> {
    return this.canvases.readWorkspace(projectId, canvas => this.checkpointStore.save(projectId, name, this.snapshot(projectId, canvas)));
  }
  checkpoints(projectId: string): Promise<Checkpoint[]> {
    return this.canvases.readWorkspace(projectId, canvas => this.checkpointStore.list(projectId, snapshotHash(this.snapshot(projectId, canvas))));
  }
  renameCheckpoint(projectId: string, id: string, name: unknown): { id: string; name: string } {
    return this.checkpointStore.rename(projectId, id, name);
  }
  deleteCheckpoint(projectId: string, id: string): void {
    this.checkpointStore.delete(projectId, id);
  }
  async restore(projectId: string, id: string): Promise<'restored' | 'unchanged'> {
    // Check again inside the canvas queue: another window may already have restored it.
    const restored = await this.canvases.updateWorkspace(projectId, canvas => {
      const current = this.snapshot(projectId, canvas);
      const currentHash = snapshotHash(current);
      const snapshot = this.checkpointStore.readForRestore(projectId, id, currentHash);

      if (!snapshot) { return undefined; }

      return {
        items: snapshot.canvas, persist: () => {
          if (!this.checkpointStore.hasContent(projectId, currentHash)) {
            this.checkpointStore.save(projectId, '恢复前自动存档', current, currentHash);
          }
          this.database.db.prepare('UPDATE code_projects SET revision=revision+1,epoch=epoch+1,files_json=?,items_json=?,hidden_json=? WHERE project_id=?').run(JSON.stringify(snapshot.files), JSON.stringify(snapshot.items), JSON.stringify(snapshot.hidden), projectId);
          this.plugins?.settings.restore(projectId, snapshot.pluginSettings);
          this.checkpointStore.recordRestoration(projectId, id, this.project(projectId).epoch);
          this.database.db.prepare('DELETE FROM code_works WHERE project_id=?').run(projectId);
          this.database.db.prepare('DELETE FROM code_work_nodes WHERE project_id=?').run(projectId);
          for (const binding of snapshot.bindings) { this.database.db.prepare('INSERT INTO code_work_nodes VALUES(?,?,?)').run(projectId, binding.node_id, binding.work_id); }
          for (const row of snapshot.works) { this.database.db.prepare('INSERT INTO code_works VALUES(?,?,?,?,?,?)').run(projectId, row.work_id, row.hash, row.generation_json, row.deleted, row.presented); }
        },
      };
    });

    if (restored) {
      // The project is already committed. An executor notification cannot roll it back.
      await Promise.allSettled([...this.restorationListeners].map(async listener => listener(projectId)));
    }

    return restored ? 'restored' : 'unchanged';
  }
  async closeWorkspaces(projectId: string, conversationId?: string): Promise<void> {
    const rows = this.database.db.prepare('SELECT id,conversation_id FROM code_workspaces WHERE project_id=?').all(projectId) as { id: string; conversation_id: string }[];

    for (const row of rows) {
      if (conversationId && row.conversation_id !== conversationId) { continue; }
      await this.lifecycle.forget(row.conversation_id);
      await this.stopRuntime(projectId, row.conversation_id, row.id);
    }
  }

  private async retireIdle(projectId: string, conversationId: string): Promise<boolean> {
    const workspace = this.find(projectId, conversationId);
    const handle = workspace && this.handles.get(workspace.id);

    if (!workspace || !handle) { return true; }
    const busy = () => this.runOwners.has(workspace.id) || this.syncTails.has(workspace.id)
      || this.acceptTails.has(projectId) || this.bindingTails.has(projectId);

    if (busy()) { return false; }
    const state = await this.providers.get(handle.workspace.provider)!.inspect(handle);

    if (state.status === 'checking' || busy()) { return false; }
    await this.stopRuntime(projectId, conversationId, workspace.id);

    return true;
  }

  private async stopRuntime(projectId: string, conversationId: string, id: string): Promise<void> {
    const monitor = this.monitors.get(id);
    const handle = this.handles.get(id);

    this.handles.delete(id);
    monitor?.controller.abort();
    if (monitor) { await monitor.task; this.monitors.delete(id); }
    if (handle) {
      try { await this.providers.get(handle.workspace.provider)!.stopRuntime(handle); } catch (error) {
        this.handles.set(id, handle);
        this.monitor(projectId, conversationId, id);
        throw error;
      }
    }
    this.connections.get(id)?.();
    this.connections.delete(id);
  }
  async close(): Promise<void> {
    this.closed = true;
    await this.pluginChanges;
    await this.lifecycle.close();
    this.restorationListeners.clear();
    for (const monitor of this.monitors.values()) { monitor.controller.abort(); }
    await Promise.all([...this.monitors.values()].map(monitor => monitor.task));
    await Promise.allSettled([...this.acceptTails.values(), ...this.bindingTails.values(), ...this.syncTails.values()]);
    this.monitors.clear();
    for (const unsubscribe of this.connections.values()) {
      unsubscribe();
    }
    this.connections.clear();
    await Promise.all([...this.handles.values()].map(handle => this.providers.get(handle.workspace.provider)!.stopRuntime(handle)));
    await Promise.all([...new Set(this.providers.values())].map(async provider => { await provider.close?.(); }));
    this.handles.clear();
  }
}
