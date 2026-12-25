import path from 'node:path';
import type { Resource } from '../protocol.js';
import { WorkspaceError } from '../protocol.js';
import type { WorkspacePlugin } from '../plugins.js';
import { relativePath } from './files.js';

/** Check that the document entry and resources comply with the registered views. */
export async function checkDocumentView(plugins: WorkspacePlugin[], type: string, entry: string, resources: Resource[], read: () => Promise<Uint8Array>): Promise<void> {
  const view = plugins.flatMap(plugin => plugin.views).find(candidate => candidate.type === type);
  const files = new Map(resources.map(file => [file.path, file.mediaType]));

  if (!view) { throw new WorkspaceError('PLUGIN_UNAVAILABLE', 'Unavailable plugin view: ' + type); }
  if (!view.entryTypes.includes(files.get(entry) ?? '')) { throw new WorkspaceError('PLUGIN_ENTRY', 'Unsupported entry for ' + type); }
  const rule = view.resources;

  if (!rule) { return; }
  const invalid = (): never => { throw new WorkspaceError('PLUGIN_RESOURCE', 'Invalid or missing ' + rule.list + ' resource in ' + entry); };
  let list: unknown;

  try {
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await read())) as Record<string, unknown>;

    list = data[rule.list];
  } catch { invalid(); }
  if (!Array.isArray(list) || !list.length || list.length > 10000) { return invalid(); }
  for (const item of list as Record<string, unknown>[]) {
    const file = item?.[rule.path];

    if (typeof file !== 'string' || !rule.mediaTypes.includes(files.get(path.posix.join(path.posix.dirname(entry), relativePath(file))) ?? '')) { invalid(); }
  }
}
