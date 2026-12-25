import path from 'node:path';
import { readdir, readFile, lstat } from 'node:fs/promises';
import { WORKSPACE_PROTOCOL_VERSION } from '../protocol-version.js';
import { parseJSON } from '../json.js';
import { includeProjectFile, webProject } from './project-files.js';
import { compileWork } from './compiler.js';
import { parseDeclaration, workIdPattern } from './declarations.js';
import { atomicWrite, hash, safePath, fileFingerprint, verifySources } from './files.js';
import { WorkspaceError } from '../protocol.js';
import type { Generation, WorkBaseline, WorkState, WorkspaceConfig } from '../protocol.js';

/** Tracks declarations separately; a failed scan never implies project-wide deletion. */
export class WorkCompiler {
  works: WorkState[] = [];
  private missing = new Map<string, number>();
  constructor(readonly root: string, readonly workspaceId: string, private readonly config: WorkspaceConfig = {}) {}
  async scan(): Promise<void> {
    const directory = await safePath(this.root, 'works');
    const entries = await readdir(directory, { withFileTypes: true });
    const ids = entries.filter(entry => entry.name.endsWith('.tsx')).map(entry => entry.name.slice(0, -4));

    if (ids.length > 1000) { throw new WorkspaceError('WORK_COUNT_LIMIT', '工作区最多1000件作品。'); }
    const baselines: WorkBaseline[] = await readFile(path.join(this.root, '.artis/context/works.json'), 'utf8').then(value => parseJSON<WorkBaseline[]>(value)).catch(() => []);
    const previous = new Map(this.works.map(work => [work.workId, work]));
    const results: WorkState[] = [];

    for (const workId of [...new Set([...ids, ...baselines.filter(base => !base.deleted).map(base => base.workId)])].sort()) {
      const file = `works/${workId}.tsx`;
      let old = previous.get(workId);
      const baseline = baselines.find(base => base.workId === workId);

      if (!old && baseline && /^g-[a-f0-9]{32}$/.test(baseline.hash)) {
        const restored = await readFile(await safePath(this.root, `.artis/generations/${baseline.hash}/generation.json`), 'utf8')
          .then(value => parseJSON<Generation>(value)).catch(() => undefined);

        if (restored?.protocolVersion === WORKSPACE_PROTOCOL_VERSION && restored.id === baseline.hash && restored.workspaceId === this.workspaceId && restored.workId === workId) {
          old = { workId, file, status: 'ready', inputHash: restored.inputHash, generation: restored, diagnostics: [] };
        }
      }

      if (!workIdPattern.test(workId)) { results.push({ workId, file, status: 'invalid', diagnostics: [{ code: 'WORK_ID_INVALID', message: '声明文件名必须为合法作品id。', file, workId }] }); continue; }
      if (!ids.includes(workId)) {
        const count = (this.missing.get(workId) ?? 0) + 1;

        this.missing.set(workId, count);
        if (!baseline || count < 2) { results.push({ workId, file, status: 'missing', diagnostics: [{ code: 'DECLARATION_MISSING', message: '声明暂时缺失，保留已保存内容。', file, workId }], generation: old?.generation }); continue; }
        const inputHash = hash(JSON.stringify({ protocolVersion: WORKSPACE_PROTOCOL_VERSION, workId, absent: true, baseHash: baseline.hash }));
        const generation: Generation = { protocolVersion: WORKSPACE_PROTOCOL_VERSION, id: `g-${inputHash.slice(0, 32)}`, workspaceId: this.workspaceId, workId, operation: 'delete', baseHash: baseline.hash, inputHash, createdAt: new Date().toISOString(), items: [], resources: [], sources: [] };
        const destination = path.join(this.root, '.artis/generations', generation.id);

        await atomicWrite(path.join(destination, 'generation.json'), JSON.stringify(generation));
        results.push({ workId, file, status: 'ready', generation, inputHash, diagnostics: [], synchronization: old?.generation?.id === generation.id ? old.synchronization : undefined });
        continue;
      }
      this.missing.delete(workId);
      try {
        if (old?.status === 'ready' && old.generation?.operation === 'upsert'
          && (old.generation.baseHash === (baseline?.hash ?? null) || old.generation.id === baseline?.hash)) {
          await this.verify(old.generation);
          results.push(old);
          continue;
        }
      } catch { /* Recompile changed inputs. */ }
      try {
        const result = await compileWork(this.root, this.workspaceId, workId, this.config);

        for (const resource of result.generation.resources) {
          // Compiler snapshots already populate immutable objects; derived media is copied here.
          const cached = path.join(this.root, '.artis/cache/objects', resource.hash);

          if (!await lstat(cached).catch(() => undefined)) {
            await atomicWrite(cached, await readFile(path.join(result.directory, 'files', resource.path)));
          }
          await atomicWrite(path.join(this.root, '.artis/cache/resources', resource.hash + '.json'), JSON.stringify(resource));
        }
        results.push({ workId, file, status: 'ready', generation: result.generation, inputHash: result.generation.inputHash, diagnostics: result.diagnostics, synchronization: old?.generation?.id === result.generation.id ? old.synchronization : undefined });
      } catch (error) {
        let inputHash = '';

        try {
          const source = await readFile(await safePath(this.root, file), 'utf8');
          const fingerprints: unknown[] = [source];

          try {
            const declaration = parseDeclaration(source, workId);

            for (const dependency of [declaration.props.src, declaration.props.poster].filter(Boolean)) {
              fingerprints.push(await fileFingerprint(this.root, dependency).catch(() => ({ path: dependency, missing: true })));
            }
            if (declaration.props.root) {
              let count = 0;
              const visit = async (directory: string, depth: number): Promise<void> => {
                if (depth > 32) {
 fingerprints.push('depth-limit');

 return;
}
                for (const entry of (await readdir(await safePath(this.root, directory), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
                  if (entry.name.startsWith('.') || entry.name.endsWith('.tmp') || (declaration.props.sourceRoot !== undefined && !includeProjectFile(declaration.props.sourceRoot, directory + '/' + entry.name))) { continue; }
                  if (++count > 1024) {
 fingerprints.push('count-limit');

 return;
}
                  const target = directory + '/' + entry.name;

                  if (entry.isDirectory()) { await visit(target, depth + 1); } else { fingerprints.push(await fileFingerprint(this.root, target).catch(() => ({ path: target, unreadable: true }))); }
                }
              };

              await visit(declaration.props.sourceRoot ?? declaration.props.root, 0).catch(() => { fingerprints.push('root-unreadable'); });
            }
          } catch { /* Source text alone identifies a syntax error. */ }
          inputHash = hash(JSON.stringify(fingerprints));
        } catch { /* Missing source stays diagnosed. */ }
        results.push({ workId, file, status: 'invalid', inputHash, generation: old?.generation, diagnostics: [{ code: error instanceof WorkspaceError ? error.code : 'COMPILE_FAILED', message: error instanceof Error ? error.message : String(error), file, workId }], synchronization: undefined });
      }
    }
    this.works = results;
  }
  async verify(generation: Generation): Promise<void> {
    if (generation.operation === 'delete') {
      if (await lstat(await safePath(this.root, `works/${generation.workId}.tsx`)).catch(() => undefined)) { throw new WorkspaceError('INPUT_CHANGED', '声明已经恢复，不能删除作品。', 409); }

      return;
    }
    const metadata = generation.items[0]?.extension?.artisWorkspace as { root?: string } | undefined;
    const project = webProject(generation.workId, metadata);

    if (project) {
      const declaration = 'works/' + generation.workId + '.tsx';

      await verifySources(this.root, generation.sources, file => file === declaration || includeProjectFile(project.sourceRoot, file), [declaration, project.sourceRoot]);

      return;
    }
    const selected = new Set(generation.sources.map(source => source.path));

    await verifySources(this.root, generation.sources, file => selected.has(file) || Boolean(metadata?.root && file.startsWith(metadata.root + '/')), [...selected, ...(metadata?.root ? [metadata.root] : [])]);
  }
}
