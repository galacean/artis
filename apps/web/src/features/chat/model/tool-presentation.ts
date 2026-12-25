import type { Translate } from '../../../shared/i18n';
export type ToolPresentationKind = 'write' | 'edit' | 'read' | 'run' | 'search' | 'fetch' | 'canvas' | 'media' | 'todo' | 'other'

export type ToolPresentation = {
  kind: ToolPresentationKind;
  label: string;
  summary: string;
}

const toolAliases: [ToolPresentationKind, RegExp][] = [
  ['write', /^(write|write_file|create_file|createfile|save_file)$/i],
  ['edit', /^(edit|edit_file|str_replace_edit|patch|apply_patch)$/i],
  ['read', /^(read|read_file|cat|open_file)$/i],
  ['run', /^(bash|shell|terminal|exec|exec_command|run_command)$/i],
  ['search', /^(glob|grep|search|find|ripgrep)$/i],
  ['fetch', /^(webfetch|fetch|fetch_url|http_get)$/i],
  ['canvas', /^canvas_command_proposal$/i],
  ['media', /^(media_generate|generate_media|media_task)$/i],
  ['todo', /^(todowrite|todo_write|update_plan)$/i],
];

export function normalizeToolName (name: string): string {
  return name.trim().replace(/[\s-]+/g, '_');
}

export function classifyTool (name: string): ToolPresentationKind {
  const normalized = normalizeToolName(name);

  return toolAliases.find(([, matcher]) => matcher.test(normalized))?.[0] ?? 'other';
}

function safeString (value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function field (input: unknown, names: string[]): string | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return undefined;
  }
  const record = input as Record<string, unknown>;

  for (const name of names) {
    const value = safeString(record[name]);

    if (value) {
      return value;
    }
  }

  return undefined;
}

function displayPath (value: string): string {
  const normalized = value.replace(/\\/g, '/').replace(/^.*\/workspace\//, '');
  const parts = normalized.split('/').filter(Boolean);

  return parts.length > 3 ? `.../${parts.slice(-3).join('/')}` : parts.join('/') || value;
}

function basename (value: string): string {
  return value.replace(/\\/g, '/').split('/').filter(Boolean).at(-1) ?? value;
}

function lineCount (input: unknown): number | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return undefined;
  }
  const record = input as Record<string, unknown>;

  for (const key of ['content', 'text', 'newContent', 'new_string']) {
    if (typeof record[key] === 'string') {
      return record[key].split(/\r?\n/).length;
    }
  }
  const value = record.lines ?? record.lineCount;

  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : undefined;
}

export function presentTool (t: Translate, name: string, input: unknown, result?: unknown, isError = false): ToolPresentation {
  const kind = classifyTool(name);
  const normalized = normalizeToolName(name);
  const path = field(input, ['filePath', 'file_path', 'path', 'filename', 'file']);
  const command = field(input, ['command', 'cmd', 'script']);
  const query = field(input, ['query', 'pattern', 'searchTerm', 'url']);
  const subject = path ? displayPath(path) : undefined;
  let summary = normalized || t('chat:toolPresentation.tools');

  if (kind === 'write') {
    const lines = lineCount(input);

    summary = t('chat:toolPresentation.write', { value1: subject ? basename(subject) : t('chat:toolPresentation.file'), value2: lines ? t('chat:toolPresentation.rows', { value1: lines }) : '' });
  } else if (kind === 'edit') {
    const changes = lineCount(input);

    summary = t('chat:toolPresentation.edit', { value1: subject ? basename(subject) : t('chat:toolPresentation.file'), value2: changes ? t('chat:toolPresentation.modified', { value1: changes }) : '' });
  } else if (kind === 'read') {
    summary = t('chat:toolPresentation.read', { value1: subject ? basename(subject) : t('chat:toolPresentation.file') });
  } else if (kind === 'run') {
    summary = t('chat:toolPresentation.run', { value1: command ? command.slice(0, 100) : t('chat:toolPresentation.command') });
  } else if (kind === 'search') {
    summary = t('chat:toolPresentation.search', { value1: query ? query.slice(0, 100) : t('chat:toolPresentation.project') });
  } else if (kind === 'fetch') {
    summary = t('chat:toolPresentation.read', { value1: query ? query.slice(0, 100) : t('chat:toolPresentation.link') });
  } else if (kind === 'canvas') {
    summary = t('chat:toolPresentation.prepareCanvasModification');
  } else if (kind === 'media') {
    summary = t('chat:toolPresentation.generateMedia');
  } else if (kind === 'todo') {
    summary = t('chat:toolPresentation.updateTaskList');
  } else {
    summary = (normalized || t('chat:toolPresentation.tools')).slice(0, 96);
  }
  if (isError) {
    summary += t('chat:toolPresentation.failure');
  } else if (result !== undefined) {
    summary += t('chat:toolPresentation.complete');
  }

  return { kind, label: normalized || name || t('chat:toolPresentation.tools'), summary };
}
