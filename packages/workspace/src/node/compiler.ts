import path from 'node:path';
import { mkdir, open, rename, rm, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { WORKSPACE_PROTOCOL_VERSION } from '../protocol-version.js';
import type { CanvasItem, Diagnostic, Generation, Resource, WorkspaceConfig } from '../protocol.js';
import { resourceReference, WorkspaceError } from '../protocol.js';
import { atomicWrite, canonicalRoot, hash, relativePath, snapshot, snapshotFiles, stableRead, verifySources } from './files.js';
import { declarationItem } from './declarations.js';
import { derivePoster, mime, probeMedia, validateSignature } from './media.js';
import { validateDocumentDependencies } from './documents.js';
import { checkDocumentView } from './document-views.js';
import { readPluginCatalog } from './scaffold.js';
import { includeProjectFile, verifyBuild, webProject } from './project-files.js';
import { sizeMedia } from './layout.js';

/** Check if the work element satisfies the canvas data constraints. */
export function validateItems(value: unknown): asserts value is CanvasItem[] {
  if (!Array.isArray(value) || value.length > 10000) {
    throw new WorkspaceError('SCHEMA_INVALID', '输出必须为至多 10000 个节点的数组。');
  }
  const ids = new Set<string>();

  for (const raw of value as unknown[]) {
    if (!raw || typeof raw !== 'object') {
      throw new WorkspaceError('SCHEMA_INVALID', '节点必须为对象。');
    }
    const item = raw as Record<string, unknown>;

    if (typeof item.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,118}$/.test(item.id) || ids.has(item.id) || typeof item.type !== 'string' || !['sprite', 'video', 'text', 'group', 'card'].includes(item.type) || !item.property || typeof item.property !== 'object' || Array.isArray(item.property)) {
      throw new WorkspaceError('SCHEMA_INVALID', '节点 id、类型或属性无效，或存在重复 id。');
    }
    const property = item.property as Record<string, unknown>;

    if (item.type === 'card' && (property.cardType !== 'artis.workspace' || property.html !== undefined)) {
      throw new WorkspaceError('SCHEMA_INVALID', '作品 Card 必须由文档渲染插件管理。');
    }
    if (['sprite', 'video', 'card'].includes(item.type)) {
      const extension = item.extension as Record<string, unknown> | undefined;
      const metadata = extension?.artisWorkspace as Record<string, unknown> | undefined;

      if (!metadata || typeof metadata.source !== 'string' || typeof metadata.kind !== 'string') {
        throw new WorkspaceError('SCHEMA_INVALID', '资源节点需要有效的组件声明。');
      }
    }
    if (item.type === 'text' && typeof property.text !== 'string') {
      throw new WorkspaceError('SCHEMA_INVALID', 'Text.text 必须为字符串。');
    }
    if (item.parentId !== undefined && typeof item.parentId !== 'string') {
      throw new WorkspaceError('SCHEMA_INVALID', 'parentId 必须是字符串。');
    }
    for (const field of ['width', 'height']) {
      if (typeof property[field] !== 'number' || !Number.isFinite(property[field]) || property[field] < 0) {
        throw new WorkspaceError('SCHEMA_INVALID', `节点 ${field} 无效。`);
      }
    }
    if (!Array.isArray(property.position) || property.position.length !== 2 || (property.position as unknown[]).some(value => typeof value !== 'number' || !Number.isFinite(value))) {
      throw new WorkspaceError('SCHEMA_INVALID', '节点 position 无效。');
    }
    ids.add(item.id);
  }
  const items = value as CanvasItem[];
  const byId = new Map(items.map(item => [item.id, item]));

  for (const item of items) {
    const visited = new Set<string>([item.id]);
    let parent = item.parentId;

    while (parent) {
      const ancestor = byId.get(parent);

      if (!ancestor || visited.has(parent) || ancestor.type !== 'group') {
        throw new WorkspaceError('HIERARCHY_INVALID', 'Group 层级包含缺失父节点或循环。');
      }
      visited.add(parent);
      parent = ancestor.parentId;
      if (visited.size > 64) {
        throw new WorkspaceError('HIERARCHY_LIMIT', 'Group 嵌套不能超过 64 层。');
      }
    }
    if (item.type === 'group' && (!Array.isArray(item.property.children) || (item.property.children as unknown[]).some(id => typeof id !== 'string' || byId.get(id)?.parentId !== item.id))) {
      throw new WorkspaceError('HIERARCHY_INVALID', 'Group.children 与 parentId 不一致。');
    }
  }
}
/** Compile a single piece of work in the specified workspace, returning the candidate version and diagnostic list on success, or cleaning the temporary directory and throwing an exception on failure. */
export async function compileWork(root: string, workspaceId: string, workId: string, config: WorkspaceConfig = {}): Promise<{
  generation: Generation;
  directory: string;
  diagnostics: Diagnostic[];
}> {
  root = await canonicalRoot(root);
  const diagnostics: Diagnostic[] = [];
  const base = path.join(root, '.artis', 'generations');
  const stage = path.join(base, `.stage-${randomUUID()}`);
  const declaration = `works/${workId}.tsx`;

  await mkdir(stage, { recursive: true });
  try {
    const bytes = await stableRead(root, declaration, 2 * 1024 * 1024);
    const item = declarationItem(new TextDecoder('utf-8', { fatal: true }).decode(bytes), workId);
    const items = [item];

    validateItems(items);
    let sources = await snapshotFiles(root, path.join(stage, 'files'), [declaration]);

    if (sources[0].hash !== hash(bytes)) { throw new WorkspaceError('INPUT_CHANGED', '声明在读取期间变化。'); }
    const project = webProject(workId, item.extension?.artisWorkspace);
    const declared = new Set<string>();
    const roots = new Set<string>();

    for (const item of items) {
      const metadata = item.extension?.artisWorkspace as {
        source: string;
        poster?: string;
        root?: string;
      } | undefined;

      if (!metadata?.source) {
        continue;
      }
      declared.add(relativePath(metadata.source));
      if (metadata.poster) {
        declared.add(relativePath(metadata.poster));
      }
      if (metadata.root) {
        roots.add(relativePath(metadata.root));
      }
    }
    if (project) { roots.add(project.sourceRoot); }
    const selectedResource = (file: string): boolean => project ? includeProjectFile(project.sourceRoot, file) : declared.has(file) || [...roots].some(root => file === root || file.startsWith(root + '/'));
    const sourcePaths = new Set(sources.map(file => file.path));
    const selected = (file: string): boolean => sourcePaths.has(file) || selectedResource(file);
    const scopes = [declaration, ...declared, ...roots];
    const resourceFiles = await snapshot(root, path.join(stage, 'files'), selectedResource, [...declared, ...roots]);
    const sourceMap = new Map(sources.map(file => [file.path, file]));

    for (const file of resourceFiles) {
      if (sourceMap.has(file.path) && sourceMap.get(file.path)!.hash !== file.hash) {
        throw new WorkspaceError('INPUT_CHANGED', '资源收集期间源码发生变化。');
      }
      sourceMap.set(file.path, file);
    }
    sources = [...sourceMap.values()].sort((a, b) => a.path.localeCompare(b.path));
    if (sources.length > 1024 || sources.reduce((size, file) => size + file.size, 0) > Math.min(config.maxTotalBytes ?? 1024 * 1024 * 1024, 1024 * 1024 * 1024)) {
      throw new WorkspaceError('GENERATION_LIMIT', '选定源码与资源超过工作区快照限制。');
    }
    if (project) { verifyBuild(project, sources); }
    const resources = new Map<string, Resource>();
    const add = async (input: string): Promise<Resource> => {
      const file = relativePath(input);

      if (!sources.some(source => source.path === file)) {
        throw new WorkspaceError('RESOURCE_MISSING', `资源未包含在工作区快照中：${file}`);
      }
      const source = sources.find(source => source.path === file)!;

      if (source.size > (config.maxFileBytes ?? 512 * 1024 * 1024)) {
        throw new WorkspaceError('FILE_LIMIT', `文件超过限制：${file}`);
      }
      const handle = await open(path.join(stage, 'files', file), 'r');
      const header = Buffer.alloc(64);

      try {
        const { bytesRead } = await handle.read(header);

        validateSignature(file, header.subarray(0, bytesRead));
      } finally {
        await handle.close();
      }
      const resource = { path: file, hash: source.hash, size: source.size, mediaType: mime(file) };

      resources.set(file, resource);

      return resource;
    };

    for (const item of items) {
      const metadata = item.extension?.artisWorkspace as {
        kind: string;
        viewType?: string;
        source: string;
        poster?: string;
        root?: string;
        resource?: string;
        mediaType?: string;
        files?: string[];
      } | undefined;

      if (!metadata?.source) {
        continue;
      }
      const resource = await add(metadata.source);

      metadata.source = resource.path;
      metadata.resource = resourceReference(resource.hash);
      metadata.mediaType = resource.mediaType;
      const matchKind = metadata.kind === 'image' ? 'image/' : metadata.kind === 'video' ? 'video/' : metadata.kind === 'audio' ? 'audio/' : undefined;

      if (matchKind && !resource.mediaType.startsWith(matchKind)) {
        throw new WorkspaceError('RESOURCE_TYPE', `${item.id} 的文件类型与组件不匹配。`);
      }
      if (metadata.root) {
        const rootPath = relativePath(metadata.root);

        if (!resource.path.startsWith(rootPath + '/')) {
          throw new WorkspaceError('DOCUMENT_ROOT', '文档入口必须位于声明的 root 内。');
        }
        metadata.root = rootPath;
        metadata.files = [];
        for (const file of sources.filter(file => file.path.startsWith(rootPath + '/'))) {
          metadata.files.push((await add(file.path)).path);
        }
      } else {
        metadata.files = [resource.path];
      }
      if (metadata.kind === 'document' && metadata.viewType) {
        const { viewType } = metadata;

        await checkDocumentView(await readPluginCatalog(root), viewType, metadata.source, [...resources.values()],
          () => stableRead(path.join(stage, 'files'), metadata.source, 2 * 1024 * 1024));
      }
      if (metadata.kind === 'image') {
        item.property.image = metadata.resource;
        try {
          const media = await probeMedia(path.join(stage, 'files', resource.path), resource.hash);

          if (!media.width || !media.height) {throw new WorkspaceError('MEDIA_INVALID', `图片没有可显示的尺寸：${resource.path}`);}

          sizeMedia(item, media.width, media.height);
        } catch (error) {
          if (resource.mediaType !== 'image/svg+xml' && !(error instanceof WorkspaceError && error.code === 'MEDIA_TOOL_MISSING')) {throw error;}
        }
      }
      if (metadata.kind === 'video' || metadata.kind === 'audio') {
        const media = await probeMedia(path.join(stage, 'files', resource.path), resource.hash);

        Object.assign(metadata, media);
        if (metadata.kind === 'video' && (!media.width || !media.height)) {
          throw new WorkspaceError('MEDIA_INVALID', '视频没有可显示的画面。');
        }
        sizeMedia(item, media.width, media.height);
        if (metadata.kind === 'video' && media.duration !== undefined) {
          item.duration = media.duration;
        }
        if (metadata.kind === 'video') {
          item.property.video = metadata.resource;
          if (metadata.poster) {
            const poster = await add(metadata.poster);

            if (!poster.mediaType.startsWith('image/')) {
              throw new WorkspaceError('POSTER_INVALID', 'poster 必须引用图片。');
            }
            item.property.poster = resourceReference(poster.hash);
          } else {
            try {
              const bytes = await derivePoster(path.join(stage, 'files', resource.path), resource.hash, path.join(root, '.artis', 'cache', 'posters'));
              const poster = { path: `.artis-derived/${hash(bytes)}.png`, hash: hash(bytes), size: bytes.length, mediaType: 'image/png' };

              await atomicWrite(path.join(stage, 'files', poster.path), bytes);
              resources.set(poster.path, poster);
              item.property.poster = resourceReference(poster.hash);
            } catch (error) {
              diagnostics.push({ code: 'POSTER_UNAVAILABLE', message: error instanceof Error ? error.message : '无法提取封面。', nodeId: item.id });
            }
          }
        }
      }
    }
    await validateDocumentDependencies(path.join(stage, 'files'), items, [...resources.values()]);
    await verifySources(root, sources, selected, scopes);
    const inputHash = hash(JSON.stringify(sources));
    const baselines = await readFile(path.join(root, '.artis/context/works.json'), 'utf8').then(value => JSON.parse(value) as { workId: string; hash: string }[]).catch(() => []);
    const baseHash = baselines.find(value => value.workId === workId)?.hash ?? null;
    const id = `g-${hash(JSON.stringify({ protocolVersion: WORKSPACE_PROTOCOL_VERSION, workId, inputHash, items, resources: [...resources.values()], baseHash })).slice(0, 32)}`;
    const generation: Generation = { protocolVersion: WORKSPACE_PROTOCOL_VERSION, id, workspaceId, workId, operation: 'upsert', baseHash, inputHash, createdAt: new Date().toISOString(), items, resources: [...resources.values()], sources };

    await atomicWrite(path.join(stage, 'generation.json'), JSON.stringify(generation));
    const destination = path.join(base, id);

    await rename(stage, destination).catch(async error => {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' && (error as NodeJS.ErrnoException).code !== 'ENOTEMPTY') {
        throw error;
      }
      await rm(stage, { recursive: true, force: true });
    });

    return { generation, directory: destination, diagnostics };
  } catch (error) {
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
}
