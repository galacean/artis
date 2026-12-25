import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv } from 'ajv';
import type { ValidateFunction } from 'ajv';
import { parseDocument } from 'yaml';
import { canonicalSerialize } from '@galacean/artis-app-protocol';

export type JSONSchema = Record<string, unknown>

export type BuiltInCommand = {
  id: string;
  description: string;
  argsSchema: JSONSchema;
  example: Record<string, unknown>;
  skillId: string;
}

export type BuiltInSkill = {
  id: string;
  description: string;
  instructions: string;
  references: ReadonlyMap<string, string>;
  contentHash: string;
}

/** The built-in skill directory that can be used at runtime. */
export type BuiltInSkillCatalog = {
  commands: readonly BuiltInCommand[];
  skills: readonly BuiltInSkill[];
  contentHash: string;
  snapshotFiles: ReadonlyMap<string, string>;
}

type SkillFrontmatter = {
  name: string;
  description: string;
  references: string[];
}

const SKILL_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const COMMAND_ID_PATTERN = /^[a-z][A-Za-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*)+$/;

export class BuiltInSkillValidationError extends Error {
  constructor (message: string) {
    super(message);
    this.name = 'BuiltInSkillValidationError';
  }
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseSkillDocument (raw: string, skillId: string): { frontmatter: SkillFrontmatter; instructions: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/.exec(raw);

  if (!match) {
    throw new BuiltInSkillValidationError(`Skill ${skillId} must start with YAML frontmatter.`);
  }
  const document = parseDocument(match[1], { prettyErrors: false, uniqueKeys: true });

  if (document.errors.length > 0) {
    throw new BuiltInSkillValidationError(`Skill ${skillId} has invalid YAML frontmatter.`);
  }
  const data = document.toJS() as unknown;

  if (!isRecord(data)) {
    throw new BuiltInSkillValidationError(`Skill ${skillId} frontmatter must be an object.`);
  }
  if (data.name !== skillId || !SKILL_ID_PATTERN.test(skillId)) {
    throw new BuiltInSkillValidationError(`Skill ${skillId} frontmatter name must match its directory.`);
  }
  if (typeof data.description !== 'string' || !data.description.trim()) {
    throw new BuiltInSkillValidationError(`Skill ${skillId} must declare a non-empty description.`);
  }
  const references = isRecord(data.metadata) ? data.metadata.references ?? [] : [];

  if (!Array.isArray(references) || references.some(reference => typeof reference !== 'string')) {
    throw new BuiltInSkillValidationError(`Skill ${skillId} references must be an array of paths.`);
  }
  const instructions = match[2].trim();

  if (!instructions) {
    throw new BuiltInSkillValidationError(`Skill ${skillId} must contain workflow instructions.`);
  }

  return {
    frontmatter: {
      name: data.name,
      description: data.description.trim(),
      references: references as string[],
    },
    instructions,
  };
}

function resolveReferencePath (skillDirectory: string, skillId: string, reference: string): string {
  const normalized = reference.replaceAll('\\', '/');

  if (!normalized.startsWith('references/') || path.posix.normalize(normalized) !== normalized || normalized.includes('\0')) {
    throw new BuiltInSkillValidationError(`Skill ${skillId} has unsafe reference path ${reference}.`);
  }
  const resolved = path.resolve(skillDirectory, normalized);

  if (!resolved.startsWith(`${path.resolve(skillDirectory)}${path.sep}`)) {
    throw new BuiltInSkillValidationError(`Skill ${skillId} reference escapes its directory.`);
  }

  return resolved;
}

async function readDirectoryFiles (directory: string, prefix = ''): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const entries = await readdir(directory, { withFileTypes: true });

  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const relativePath = prefix ? path.posix.join(prefix, entry.name) : entry.name;
    const absolutePath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      for (const [nestedPath, content] of await readDirectoryFiles(absolutePath, relativePath)) {
        files.set(nestedPath, content);
      }
    } else if (entry.isFile() || entry.isSymbolicLink() && (await stat(absolutePath)).isFile()) {
      files.set(relativePath, await readFile(absolutePath, 'utf8'));
    } else {
      throw new BuiltInSkillValidationError(`Skill file ${relativePath} is not a regular file.`);
    }
  }

  return files;
}

export function hashSkillSnapshotFiles (files: ReadonlyMap<string, string>): string {
  const entries = [...files.entries()].sort(([left], [right]) => left.localeCompare(right));

  return createHash('sha256').update(canonicalSerialize(entries)).digest('hex');
}

// Use the full draft-07 vocabulary, including oneOf, conditionals and integer ranges.
const validator = new Ajv({ strictTypes: false, ownProperties: true, addUsedSchema: false });
const validators = new WeakMap<JSONSchema, ValidateFunction>();

function matchesSchema (value: unknown, schema: JSONSchema): boolean {
  let check = validators.get(schema);

  if (!check) {
    try {
      check = validator.compile(schema);
      validators.set(schema, check);
    } finally {
      validator.removeSchema(schema);
    }
  }

  return check(value) === true;
}

function parseCommands (raw: string, skillId: string): BuiltInCommand[] {
  let value: unknown;

  try {
    value = JSON.parse(raw);
  } catch {
    throw new BuiltInSkillValidationError(`Skill ${skillId} commands.json must be valid JSON.`);
  }
  if (!isRecord(value) || value.schemaVersion !== 1 || !Array.isArray(value.commands)) {
    throw new BuiltInSkillValidationError(`Skill ${skillId} commands.json must use schemaVersion 1 and contain commands.`);
  }
  const seen = new Set<string>();

  return value.commands.map((entry, index) => {
    if (!isRecord(entry) || typeof entry.id !== 'string' || !COMMAND_ID_PATTERN.test(entry.id)) {
      throw new BuiltInSkillValidationError(`Skill ${skillId} command ${index + 1} has an invalid id.`);
    }
    if (seen.has(entry.id)) {
      throw new BuiltInSkillValidationError(`Skill ${skillId} declares duplicate command ${entry.id}.`);
    }
    if (typeof entry.description !== 'string' || !entry.description.trim() || !isRecord(entry.example)) {
      throw new BuiltInSkillValidationError(`Skill ${skillId} command ${entry.id} needs a description and object example.`);
    }
    if (!isRecord(entry.argsSchema) || entry.argsSchema.type !== 'object' || !isRecord(entry.argsSchema.properties)) {
      throw new BuiltInSkillValidationError(`Skill ${skillId} command ${entry.id} argsSchema must declare an object with properties.`);
    }
    if (!matchesSchema(entry.example, entry.argsSchema)) {
      throw new BuiltInSkillValidationError(`Skill ${skillId} command ${entry.id} example does not match argsSchema.`);
    }
    seen.add(entry.id);

    return {
      id: entry.id,
      description: entry.description.trim(),
      argsSchema: entry.argsSchema,
      example: entry.example,
      skillId,
    };
  });
}

export function resolveBuiltInSkillsDirectory (): string {
  const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));

  return path.basename(path.dirname(moduleDirectory)) === 'dist'
    ? path.resolve(moduleDirectory, '../skill-resources')
    : path.resolve(moduleDirectory, '../../../..', 'skills');
}

/** Load available skills from the built-in skill catalog for testing or customizing the host. */
export async function loadBuiltInSkills (sourceDirectory = resolveBuiltInSkillsDirectory()): Promise<BuiltInSkillCatalog> {
  const entries = (await readdir(sourceDirectory, { withFileTypes: true }))
    .filter(entry => entry.isDirectory())
    .sort((left, right) => left.name.localeCompare(right.name));
  const skills: BuiltInSkill[] = [];
  const commands: BuiltInCommand[] = [];
  const commandIds = new Set<string>();
  const snapshotFiles = new Map<string, string>();
  const sourceEntries = await readdir(sourceDirectory, { withFileTypes: true });

  for (const entry of sourceEntries) {
    const filePath = path.join(sourceDirectory, entry.name);

    if (entry.isFile() || entry.isSymbolicLink() && (await stat(filePath)).isFile()) {
      snapshotFiles.set(entry.name, await readFile(filePath, 'utf8'));
    }
  }

  for (const entry of entries) {
    if (!SKILL_ID_PATTERN.test(entry.name)) {
      throw new BuiltInSkillValidationError(`Built-in Skill directory ${entry.name} is not a safe skill id.`);
    }
    const skillDirectory = path.join(sourceDirectory, entry.name);
    const files = await readDirectoryFiles(skillDirectory);
    const skillDocument = files.get('SKILL.md');

    if (skillDocument === undefined) {
      throw new BuiltInSkillValidationError(`Built-in Skill ${entry.name} is missing SKILL.md.`);
    }
    const parsed = parseSkillDocument(skillDocument, entry.name);
    const references = new Map<string, string>();

    for (const reference of parsed.frontmatter.references) {
      if (references.has(reference)) {
        throw new BuiltInSkillValidationError(`Skill ${entry.name} declares duplicate reference ${reference}.`);
      }
      resolveReferencePath(skillDirectory, entry.name, reference);

      if (!files.has(reference)) {
        throw new BuiltInSkillValidationError(`Skill ${entry.name} reference ${reference} is missing or not a file.`);
      }
      references.set(reference, files.get(reference)!);
    }
    const commandsDocument = references.get('references/commands.json');

    for (const command of commandsDocument !== undefined ? parseCommands(commandsDocument, entry.name) : []) {
      if (commandIds.has(command.id)) {
        throw new BuiltInSkillValidationError(`Built-in command ${command.id} is declared by more than one Skill.`);
      }
      commandIds.add(command.id);
      commands.push(command);
    }
    const contentHash = hashSkillSnapshotFiles(files);

    for (const [file, content] of files) {
      snapshotFiles.set(path.posix.join(entry.name, file), content);
    }
    skills.push({
      id: entry.name,
      description: parsed.frontmatter.description,
      instructions: parsed.instructions,
      references,
      contentHash,
    });
  }
  if (skills.length === 0) {
    throw new BuiltInSkillValidationError(`No built-in Skills were found in ${sourceDirectory}.`);
  }

  return { skills, commands, contentHash: hashSkillSnapshotFiles(snapshotFiles), snapshotFiles };
}

export function availableBuiltInCommands (catalog: BuiltInSkillCatalog, commandCapabilities: readonly string[]): BuiltInCommand[] {
  const liveCommands = new Set(commandCapabilities);

  return catalog.commands.filter(command => liveCommands.has(command.id));
}

export function matchesBuiltInCommandArgs (command: BuiltInCommand, args: unknown): boolean {
  return matchesSchema(args, command.argsSchema);
}

export const BUILT_IN_SKILLS_DIRECTORY = '.agents/skills';

export function composeBuiltInSkillsIndex (catalog: BuiltInSkillCatalog): string {
  return [
    'Skills available on demand (read SKILL.md with skill_reference before domain work):',
    ...catalog.skills.map(skill => `- ${skill.id}: ${skill.description} [${skill.contentHash}]`),
  ].join('\n');
}
