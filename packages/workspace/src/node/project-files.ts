import type { Generation, SourceFile } from '../protocol.js';
import { WorkspaceError } from '../protocol.js';
import { hash, relativePath } from './files.js';

/** The source code directory, entry point, and delivery directory needed for building a web page from source code. */
export type WebProject = { sourceRoot: string; root: string; source: string };
const receiptName = 'artis-build.json';

/** This function parses the metadata of an artwork to determine the entry point and directory of the web project. It returns `undefined` for non-web projects. */
export function webProject(workId: string, metadata?: unknown): WebProject | undefined {
  const value = metadata as Partial<WebProject> & { kind?: string } | undefined;

  if (value?.sourceRoot === undefined) { return; }
  const { sourceRoot, root, source } = value;

  if (value.kind !== 'document' || sourceRoot !== 'output/' + workId ||
    typeof root !== 'string' || relativePath(root) !== root || !root.startsWith(sourceRoot + '/') ||
    root.split('/')[2] === receiptName ||
    typeof source !== 'string' || relativePath(source) !== source || !source.startsWith(root + '/') || !/\.html?$/i.test(source) ||
    !includeProjectFile(sourceRoot, source)) {
    throw new WorkspaceError('DOCUMENT_ROOT', `sourceRoot 必须是 output/${workId}，root 是其下的独立产物目录，src 指向其中的 HTML 文件。`);
  }

  return { sourceRoot, root, source };
}

const excludedDirectory = /^(?:node_modules|scratch|skills|coverage|cache|__pycache__|logs?|tmp|temp|secrets?|credentials?)$/i;
const privateFile = /(?:\.(?:log|map|tsbuildinfo|tmp|pem|key|p12|pfx|jks|crt|cer|keystore|kdbx)|^(?:id_rsa|id_ed25519|credentials|secrets?|service-account)(?:\..*)?)$/i;

/** Applies to the project copy, the compiler and the service's incoming manifest. */
export function includeProjectFile(sourceRoot: string, file: string): boolean {
  if (!file.startsWith(sourceRoot + '/')) { return false; }
  const parts = file.slice(sourceRoot.length + 1).split('/');

  return parts.every(part => !part.startsWith('.') && !excludedDirectory.test(part) && !privateFile.test(part));
}

export function assertProjectOwnership(project: WebProject, otherId: string, claims: readonly string[]): void {
  // Use whole segments so e.g. "tour" and "tour-2" can coexist.
  const directory = project.sourceRoot;

  if (claims.some(file => file === directory || file.startsWith(directory + '/') || directory.startsWith(file + '/'))) {
    throw new WorkspaceError('FILE_OWNERSHIP_CONFLICT', `${directory} 与作品 ${otherId} 的路径重叠，请为工程使用独立目录。`, 409);
  }
}

/** Extract the output path declarations from the metadata located in `output/`. */
export function outputClaims(metadata: unknown): string[] {
  const data = metadata as { source?: unknown; poster?: unknown; root?: unknown; sourceRoot?: unknown } | undefined;

  return [data?.sourceRoot, data?.root, data?.source, data?.poster].filter((file): file is string =>
    typeof file === 'string' && file.startsWith('output/'));
}

/** Returns the path to the build report file within the specified Web project directory. */
export function receiptPath(project: WebProject): string {
  return project.sourceRoot + '/' + receiptName;
}

// Only relative names enter the record so a complete copy can move to its own root.
export function buildReceipt(project: WebProject, files: SourceFile[]): string {
  const prefix = project.sourceRoot + '/';
  const entries = files.filter(file => file.path.startsWith(prefix) && file.path !== receiptPath(project))
    .map(file => [file.path.slice(prefix.length), file.hash]).sort(([a], [b]) => a < b ? -1 : a === b ? 0 : 1);

  return JSON.stringify({ entry: project.source.slice(prefix.length), root: project.root.slice(prefix.length), digest: hash(JSON.stringify(entries)) }) + '\n';
}

export function verifyBuild(project: WebProject, files: SourceFile[]): void {
  if (files.find(file => file.path === receiptPath(project))?.hash !== hash(buildReceipt(project, files))) {
    throw new WorkspaceError('REBUILD_REQUIRED', '源码或产物已变化，请运行 artis-workspace build-work ' + project.sourceRoot.slice('output/'.length) + '，构建成功后再交付。');
  }
}

/** Verify that the delivery files of the web project match the candidate version. */
export function validateProjectFiles(generation: Generation, project: WebProject): void {
  const invalid = (): never => { throw new WorkspaceError('GENERATION_INVALID', '工程文件或发布资源超出声明范围。'); };
  const outputs = new Map<string, SourceFile>();
  const paths = new Set<string>();

  for (const file of generation.sources) {
    if (paths.has(file.path) || relativePath(file.path) !== file.path) { invalid(); }
    paths.add(file.path);
    if (file.path === 'works/' + generation.workId + '.tsx') { continue; }
    if (!includeProjectFile(project.sourceRoot, file.path)) { invalid(); }
    if (file.path.startsWith(project.root + '/')) { outputs.set(file.path, file); }
  }
  if (!outputs.has(project.source)) { invalid(); }
  for (const resource of generation.resources) {
    const file = outputs.get(resource.path);

    if (!file || file.hash !== resource.hash || file.size !== resource.size) { invalid(); }
    outputs.delete(resource.path);
  }
  if (outputs.size) { invalid(); }
  verifyBuild(project, generation.sources);
}
