import { createResourceReference, parseResourceReference } from '@galacean/artis-app-protocol';
import type { SharedCanvasItem } from '@galacean/artis-app-protocol';
import { parseJSON } from '@galacean/artis-workspace';
import type { Generation, SourceFile } from '@galacean/artis-workspace';
import type { AgentDatabase } from '../storage/database.js';

export type CatalogQuery = { query?: string; type?: string; origin?: string; offset?: number; limit?: number };
export type ResourceEntry = {
  reference: string; hash: string; path: string; names: string[]; origins: string[]; size: number; mimeType: string;
  itemIds: string[]; workIds: string[]; labels: string[];
};
type WorkEntry = {
  workId: string; name: string; kind: string; version: string; entry?: string;
  itemIds: string[]; sources: SourceFile[];
};

function page<T>(entries: T[], { offset = 0, limit = 10 }: CatalogQuery) {
  const end = offset + limit;

  return { items: entries.slice(offset, end), total: entries.length, ...(end < entries.length ? { nextOffset: end } : {}) };
}

function add(values: string[], value: unknown): void {
  if (typeof value === 'string' && value.trim() && !values.includes(value)) { values.push(value); }
}

/** Index only current inputs and published file works. Retained object bytes do not establish membership. */
export class ProjectCatalog {
  constructor(private readonly db: AgentDatabase['db']) {
    db.exec(`CREATE TABLE IF NOT EXISTS code_resource_names(
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      hash TEXT NOT NULL, name TEXT NOT NULL, origin TEXT NOT NULL,
      PRIMARY KEY(project_id, hash, name, origin)
    )`);
  }

  record(projectId: string, hash: string, name: string, origin: string): void {
    this.db.prepare('INSERT OR IGNORE INTO code_resource_names VALUES(?,?,?,?)').run(projectId, hash, name, origin);
  }

  inputs(projectId: string, files: Record<string, SourceFile>, items: readonly { id?: string; name?: unknown; extension?: unknown; property: object }[]): ResourceEntry[] {
    const resources = new Map<string, ResourceEntry>();
    const metadata = this.db.prepare('SELECT media_type FROM code_resources WHERE project_id=? AND hash=?');
    const names = this.db.prepare('SELECT name,origin FROM code_resource_names WHERE project_id=? AND hash=? ORDER BY name,origin');

    for (const file of Object.values(files)) {
      if (!file.path.startsWith('references/') || resources.has(file.hash)) { continue; }
      const row = metadata.get(projectId, file.hash) as { media_type: string } | undefined;

      if (!row) { continue; }
      const entry: ResourceEntry = {
        hash: file.hash, reference: createResourceReference(file.hash, file.path.split('.').at(-1)), path: file.path,
        size: file.size, mimeType: row.media_type, names: [], origins: [], labels: [], itemIds: [], workIds: [],
      };

      for (const alias of names.all(projectId, file.hash) as { name: string; origin: string }[]) {
        add(entry.names, alias.name);
        add(entry.origins, alias.origin);
      }
      resources.set(file.hash, entry);
    }
    for (const item of items) {
      const upload = (item.extension as { artisFile?: { path?: string; fileName?: string } } | undefined)?.artisFile;
      const property = item.property as Record<string, unknown>;
      const references = [upload?.path, property.image, property.video, property.poster, property.audio];

      for (const ref of references) {
        if (typeof ref !== 'string') { continue; }
        const resource = resources.get(parseResourceReference(ref)?.hash ?? '');

        if (resource) {
          add(resource.itemIds, item.id);
          add(resource.labels, item.name);
          if (ref === upload?.path) { add(resource.names, upload.fileName); }
        }
      }
    }

    return [...resources.values()].sort((a, b) => a.reference.localeCompare(b.reference));
  }

  read(projectId: string, items: SharedCanvasItem[]) {
    const project = this.db.prepare('SELECT files_json FROM code_projects WHERE project_id=?').get(projectId) as { files_json: string } | undefined;
    const inputs = this.inputs(projectId, project ? parseJSON(project.files_json) : {}, items);
    const byPath = new Map(inputs.map(entry => [entry.path, entry]));
    const rows = this.db.prepare('SELECT work_id,hash,generation_json FROM code_works WHERE project_id=? AND deleted=0 ORDER BY work_id').all(projectId) as
      { work_id: string; hash: string; generation_json: string }[];
    const bindings = new Map<string, string[]>();

    for (const item of items) {
      const id = (item.extension as { artisWorkspace?: { workId?: string } } | undefined)?.artisWorkspace?.workId;

      if (id) {
        const ids = bindings.get(id) ?? [];

        ids.push(item.id);
        bindings.set(id, ids);
      }
    }
    const works = rows.map(({ work_id: workId, hash, generation_json }): WorkEntry => {
      const generation = parseJSON<Generation>(generation_json);
      const item = generation.items[0];
      const metadata = item?.extension?.artisWorkspace as { kind?: string; source?: string } | undefined;
      const itemIds = bindings.get(workId) ?? [];

      for (const source of generation.sources) {
        const resource = byPath.get(source.path);

        if (resource) {
          add(resource.workIds, workId);
          for (const id of itemIds) { add(resource.itemIds, id); }
        }
      }

      return { workId, name: item?.name ?? workId, kind: metadata?.kind ?? item?.type ?? 'unknown',
        version: hash, entry: metadata?.source, itemIds, sources: generation.sources };
    });

    return { inputs, works };
  }
}

export function queryCatalog(catalog: ReturnType<ProjectCatalog['read']>, operation: 'resource_list' | 'resource_inspect' | 'work_list' | 'work_inspect', query: CatalogQuery & { reference?: string; workId?: string }) {
  const q = query.query?.trim().toLowerCase() ?? '';
  const matches = (values: string[]) => values.some(value => value.toLowerCase().includes(q));

  if (operation === 'resource_inspect') {
    const found = catalog.inputs.find(entry => entry.reference === query.reference);

    if (!found) { return { errorCode: 'RESOURCE_NOT_FOUND' }; }
    const { names, labels, workIds, itemIds, ...info } = found;

    return { ...info, names: page(names, query), labels: page(labels, query), workIds: page(workIds, query), itemIds: page(itemIds, query) };
  }
  if (operation === 'work_inspect') {
    const work = catalog.works.find(entry => entry.workId === query.workId);

    if (!work) { return { errorCode: 'WORK_NOT_FOUND' }; }
    const { sources, itemIds, ...details } = work;

    return { ...details, itemIds: page(itemIds, query), files: page(sources, query) };
  }
  if (operation === 'resource_list') {
    const found = catalog.inputs.filter(entry =>
      (!query.origin || entry.origins.includes(query.origin)) &&
      (!query.type || entry.mimeType === query.type || entry.mimeType.startsWith(query.type + '/')) &&
      matches([entry.reference, ...entry.names, ...entry.labels, ...entry.workIds]));

    return page(found.map(entry => ({
      reference: entry.reference, names: entry.names.slice(0, 3), labels: entry.labels.slice(0, 3),
      mimeType: entry.mimeType, size: entry.size, origins: entry.origins,
    })), query);
  }
  const found = catalog.works.filter(work => (!query.type || query.type === work.kind) && matches([work.workId, work.name, work.entry ?? '']));

  return page(found.map(work => ({
    workId: work.workId, name: work.name, kind: work.kind, version: work.version, visibleOnCanvas: work.itemIds.length > 0,
  })), query);
}
