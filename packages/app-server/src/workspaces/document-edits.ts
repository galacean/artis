import type { DocumentEditChange, DocumentEditRequest, DocumentSources } from '@galacean/artis-app-protocol';
import { WorkspaceError } from '@galacean/artis-workspace';
import { applyHtmlElementPatch } from '@galacean/design-system/html-element-patch';
import type { HtmlElementPatchOperation } from '@galacean/design-system/html-element-patch';

function invalid(): never {
  throw new WorkspaceError('EDIT_INVALID', '文件修改请求无效。');
}

function patchElement(html: string, change: Extract<DocumentEditChange, { kind: 'element' }>): string {
  const operations: HtmlElementPatchOperation[] = [];

  if (typeof change.selector !== 'string' || !change.selector.trim() || change.selector.length > 2048) { invalid(); }
  if (change.text !== undefined) {
    if (typeof change.text !== 'string') { invalid(); }
    operations.push({ op: 'set-text', value: change.text });
  }
  if (change.styles !== undefined) {
    if (!change.styles || typeof change.styles !== 'object' || Array.isArray(change.styles)) { invalid(); }
    for (const [name, value] of Object.entries(change.styles)) {
      if (typeof value !== 'string' || !['color', 'font-size'].includes(name) || /[;{}<>]|url\s*\(/i.test(value) || value.length > 128) { invalid(); }
    }
    if (Object.keys(change.styles).length) { operations.push({ op: 'set-styles', styles: change.styles }); }
  }
  if (!operations.length) { invalid(); }
  try {
    return applyHtmlElementPatch({ html, selector: change.selector, operations }).html;
  } catch (error) {
    throw new WorkspaceError('EDIT_INVALID', error instanceof Error ? error.message : '无法修改此元素。');
  }
}

/** Build all replacements against a single authoritative snapshot before opening a validation workspace. */
export function documentReplacements(snapshot: DocumentSources, request: DocumentEditRequest): Map<string, string> {
  const { changes, expectedHash, expectedRevision, epoch, clientRequestId } = request;

  if (typeof clientRequestId !== 'string' || !clientRequestId || clientRequestId.length > 128 ||
    !Array.isArray(changes) || !changes.length || changes.length > snapshot.files.length) { invalid(); }
  if (epoch !== snapshot.epoch || expectedRevision !== snapshot.revision || expectedHash !== snapshot.contentHash) {
    throw new WorkspaceError('FILE_CONFLICT', '作品已有新版，请重新读取。', 409);
  }
  const replacements = new Map<string, string>();

  for (const change of changes) {
    if (!change || replacements.has(change.file)) { invalid(); }
    const file = snapshot.files.find(file => file.path === change.file);

    if (!file) { invalid(); }
    if (file.sha256 !== change.sha256) { throw new WorkspaceError('FILE_CONFLICT', '源文件已有新版，请重新读取。', 409); }
    const text = change.kind === 'source' ? change.text
      : change.kind === 'element' && change.file === snapshot.entry && /\.html?$/i.test(change.file) ? patchElement(file.text, change) : invalid();

    if (typeof text !== 'string' || Buffer.byteLength(text) > 2 * 1024 * 1024) { invalid(); }
    replacements.set(file.path, text);
  }

  return replacements;
}
