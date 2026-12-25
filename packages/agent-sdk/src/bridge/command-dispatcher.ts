import { Validator } from '@cfworker/json-schema';
import { createRequestId, parseCanvasCommandProposal } from '../protocol';
import type { CanvasCommand, CanvasCommandProposal, CanvasSnapshot, JSONObject } from '../protocol';
import type { ArtisCanvasAdapter, CanvasCommandValidation, CommandAgentMetadata } from './canvas-bridge';
import { getAgentCommandMetadata } from './agent-command-metadata';

/** @hidden */
export type DispatchedCanvasCommand = {
  command: CanvasCommand;
  args: Record<string, unknown>;
  affectedElementIds: string[];
  changesDocument: boolean;
  requiresConfirmation: boolean;
}

/** @hidden */
export type CommandDispatchResult = {
  validation: CanvasCommandValidation;
  commands: DispatchedCanvasCommand[];
}

/** @hidden */
export type CommandDispatcherOptions = {
  agentCommandMetadata?: Readonly<Record<string, CommandAgentMetadata>>;
  allowedResourceDomains?: readonly string[];
  createId?: () => string;
  resolveProjectAssetURL?: (relativePath: string) => string | undefined;
}

type DispatchContext = {
  snapshot: CanvasSnapshot;
  artis: ArtisCanvasAdapter;
}

const SENSITIVE_KEY = /(?:authorization|cookie|password|secret|signature|token)/i;
const RESOURCE_KEY = /^(?:image|video|effects|fontUrl|resourceUrl|newImageUrl|newVideoUrl|newUrl)$/;

/** @hidden */
export function isAgentCommand (artis: ArtisCanvasAdapter, commandId: string, customMetadata?: Readonly<Record<string, CommandAgentMetadata>>): boolean {
  return artis.command.getRegisteredCommands().includes(commandId) && getAgentCommandMetadata(commandId, customMetadata)?.agentCallable === true;
}

class DispatchError extends Error {
  constructor (readonly code: string, message: string) {
    super(message);
  }
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function publicHostname (hostname: string): boolean {
  const host = hostname.toLowerCase();

  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1') {
    return false;
  }
  const parts = host.split('.').map(Number);

  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }

  return parts[0] !== 10 && parts[0] !== 127 && !(parts[0] === 169 && parts[1] === 254)
    && !(parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) && !(parts[0] === 192 && parts[1] === 168);
}

function normalizeJSON (value: unknown, options: CommandDispatcherOptions, depth = 0, key?: string): unknown {
  if (depth > 12 || value === undefined || typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
    throw new DispatchError('INVALID_ARGUMENTS', 'Command arguments must be bounded JSON values.');
  }
  if (value === null || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new DispatchError('INVALID_ARGUMENTS', 'Command numeric arguments must be finite.');
    }

    return value;
  }
  if (typeof value === 'string') {
    if (value.length > 64_000) {
      throw new DispatchError('INVALID_ARGUMENTS', 'Command string argument is too large.');
    }
    if (!key || !RESOURCE_KEY.test(key)) {
      return value;
    }
    const resolved = options.resolveProjectAssetURL?.(value);
    const resource = resolved ?? value;
    let url: URL;

    try {
      url = new URL(resource);
    } catch {
      throw new DispatchError('INVALID_RESOURCE_URL', `Invalid resource in ${key}.`);
    }
    const hostname = url.hostname.toLowerCase();
    const allowed = resolved !== undefined || (url.protocol === 'https:' && publicHostname(hostname)
      && (options.allowedResourceDomains ?? []).some(domain => hostname === domain || hostname.endsWith(`.${domain}`)));

    if (!allowed) {
      throw new DispatchError('RESOURCE_URL_NOT_ALLOWED', `Resource host ${hostname} is not allowed.`);
    }

    // Resolution validates access; the command keeps the stable reference.
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length > 1_000) {
      throw new DispatchError('INVALID_ARGUMENTS', 'Command array argument is too large.');
    }

    return value.map(entry => normalizeJSON(entry, options, depth + 1));
  }
  if (!isRecord(value)) {
    throw new DispatchError('INVALID_ARGUMENTS', 'Command arguments must be JSON objects.');
  }
  const result: Record<string, unknown> = {};

  for (const [nestedKey, nestedValue] of Object.entries(value)) {
    if (SENSITIVE_KEY.test(nestedKey)) {
      throw new DispatchError('SENSITIVE_ARGUMENT', `Argument ${nestedKey} is not allowed.`);
    }
    result[nestedKey] = normalizeJSON(nestedValue, options, depth + 1, nestedKey);
  }

  return result;
}

function requireElementName (name: unknown): void {
  if (typeof name !== 'string' || !name.trim()) {
    throw new DispatchError('INVALID_ARGUMENTS', 'New non-text elements require a non-blank content or purpose name.');
  }
}

function prepareCreateArgs (args: JSONObject, createId: () => string): JSONObject {
  const source = args.schemas;
  const schemas = Array.isArray(source) ? source : [source];

  if (!schemas.length || schemas.some(schema => !isRecord(schema) || typeof schema.type !== 'string' || !isRecord(schema.property))) {
    throw new DispatchError('INVALID_ARGUMENTS', 'item.create requires one or more element schemas.');
  }
  const idMap = new Map<string, string>();
  const created = schemas.map(schema => {
    const copy = structuredClone(schema) as Record<string, unknown>;

    if (copy.type !== 'text' || copy.name !== undefined) {
      requireElementName(copy.name);
    }
    const nextId = createId();

    if (typeof copy.id === 'string') {
      idMap.set(copy.id, nextId);
    }
    copy.id = nextId;

    return copy;
  });

  for (const schema of created) {
    if (typeof schema.parentId === 'string') {
      schema.parentId = idMap.get(schema.parentId) ?? schema.parentId;
    }
    const property = schema.property as Record<string, unknown>;

    if (Array.isArray(property.children)) {
      property.children = property.children.map((id: unknown) => typeof id === 'string' ? idMap.get(id) ?? id : id);
    }
  }

  return { ...args, schemas: Array.isArray(source) ? created : created[0] } as JSONObject;
}

function prepareAssetImportArgs (args: JSONObject, options: CommandDispatcherOptions): JSONObject {
  if (typeof args.kind !== 'string' || !['image', 'video', 'effect'].includes(args.kind)
    || !isRecord(args.source) || args.source.type !== 'url' || typeof args.source.url !== 'string') {
    throw new DispatchError('INVALID_ARGUMENTS', 'asset.import requires an image, video, or effect URL source.');
  }
  requireElementName(isRecord(args.schema) ? args.schema.name : undefined);

  return {
    ...args,
    source: { ...args.source, url: normalizeJSON(args.source.url, options, 0, 'resourceUrl') },
  } as JSONObject;
}

function validateCropArgs (args: JSONObject): void {
  const box = args.cropBox;

  if (typeof args.sourceItemId !== 'string' || !args.sourceItemId
    || !isRecord(box)
    || !['x', 'y', 'width', 'height'].every(key => typeof box[key] === 'number')
    || (box.x as number) >= 1 || (box.y as number) >= 1
    || (box.x as number) + (box.width as number) <= 0
    || (box.y as number) + (box.height as number) <= 0
    || (box.width as number) <= 0 || (box.height as number) <= 0
    || args.gap !== undefined && (typeof args.gap !== 'number' || args.gap < 0)
    || args.select !== undefined && typeof args.select !== 'boolean') {
    throw new DispatchError('INVALID_ARGUMENTS', 'sprite.createFromCut requires a source Sprite and an intersecting positive crop box.');
  }
}

function rejected (proposal: CanvasCommandProposal, revision: number, status: 'rejected' | 'stale' | 'unsupported', code: string, message: string): CommandDispatchResult {
  return {
    validation: {
      proposalId: proposal.proposalId, status, canvasRevision: revision, requiresConfirmation: proposal.requiresConfirmation,
      commands: proposal.commands.map(command => ({ commandInstanceId: command.commandInstanceId, status, errorCode: code, diff: message })),
    },
    commands: [],
  };
}

/** Command dispatcher managed by Bridge. Hosts should use CanvasBridge.validate and execute. @hidden */
export class CommandDispatcher {
  constructor (private readonly options: CommandDispatcherOptions = {}) {}

  validate (input: CanvasCommandProposal, { snapshot, artis }: DispatchContext): CommandDispatchResult {
    let proposal: CanvasCommandProposal;

    try {
      proposal = parseCanvasCommandProposal(input);
    } catch {
      return rejected(input, snapshot.canvasRevision, 'rejected', 'INVALID_PROPOSAL', 'Proposal does not match the protocol.');
    }
    if (proposal.baseCanvasRevision !== snapshot.canvasRevision) {
      return rejected(proposal, snapshot.canvasRevision, 'stale', 'STALE_CANVAS_REVISION', 'Canvas changed after this proposal was created.');
    }
    if (proposal.commands.length > snapshot.capabilities.maxCommands) {
      return rejected(proposal, snapshot.canvasRevision, 'rejected', 'COMMAND_LIMIT_EXCEEDED', 'Proposal exceeds the command limit.');
    }
    const unsupported = proposal.commands.find(command => !isAgentCommand(artis, command.commandId, this.options.agentCommandMetadata));

    if (unsupported) {
      return rejected(proposal, snapshot.canvasRevision, 'unsupported', 'COMMAND_UNSUPPORTED', `${unsupported.commandId} is unavailable in this canvas.`);
    }
    if (proposal.commands.length > 1) {
      const atomic = new Set(artis.command.getAtomicPlanCommands?.() ?? []);

      if (!artis.command.executePlan || proposal.commands.some(command => !atomic.has(command.commandId))) {
        return rejected(proposal, snapshot.canvasRevision, 'unsupported', 'COMMAND_PLAN_UNSUPPORTED', 'This command combination cannot execute atomically.');
      }
    }
    try {
      const commands = proposal.commands.map(command => {
        const metadata = getAgentCommandMetadata(command.commandId, this.options.agentCommandMetadata);

        if (metadata?.agentCallable !== true) {
          throw new DispatchError('COMMAND_UNSUPPORTED', 'Command is not explicitly available to the Agent.');
        }
        const changesDocument = metadata.changesDocument;

        if (snapshot.capabilities.readOnly && changesDocument) {
          throw new DispatchError('CANVAS_READ_ONLY', 'Canvas is read-only.');
        }
        let args = normalizeJSON(command.args, this.options) as JSONObject;
        const validator = new Validator(metadata.argsSchema, '7', true);

        if (!validator.validate(args).valid) {
          throw new DispatchError('INVALID_ARGUMENTS', 'Command arguments do not match the registered schema.');
        }

        if (command.commandId === 'item.create') {
          args = prepareCreateArgs(args, this.options.createId ?? createRequestId);
        }
        if (command.commandId === 'asset.import') {
          args = prepareAssetImportArgs(args, this.options);
        }
        if (command.commandId === 'item.group') {
          requireElementName(args.name);
        }
        if (command.commandId === 'sprite.createFromCut') {
          validateCropArgs(args);
        }
        const resolvedIds: unknown = metadata.resolveTargetIds(args);

        if (!Array.isArray(resolvedIds)) {
          throw new DispatchError('INVALID_TARGET_METADATA', 'Registered command targets must be element IDs.');
        }
        const ids = [...new Set([...(command.targetIds ?? []), ...resolvedIds.map((id: unknown) => {
          if (typeof id !== 'string' || id.length === 0) {
            throw new DispatchError('INVALID_TARGET_METADATA', 'Registered command targets must be element IDs.');
          }

          return id;
        })])];

        for (const id of ids) {
          const schema = artis.operations.getItemSchemas([id]).find(schema => isRecord(schema) && schema.id === id);

          if (!schema || !isRecord(schema)) {
            throw new DispatchError('TARGET_NOT_FOUND', `Canvas item ${id} does not exist.`);
          }
          if (changesDocument && schema.type === 'effects') {
            throw new DispatchError('EFFECTS_READ_ONLY', `Effects item ${id} cannot be edited.`);
          }
          if (command.commandId === 'sprite.createFromCut' && id === args.sourceItemId && schema.type !== 'sprite') {
            throw new DispatchError('TARGET_TYPE_MISMATCH', `Canvas item ${id} is not a Sprite.`);
          }
          if (changesDocument && artis.operations.getItemLockState?.(id)) {
            throw new DispatchError('TARGET_LOCKED', `Canvas item ${id} is locked.`);
          }
        }

        const requiresConfirmation = metadata.risk === 'high' || (typeof metadata.requiresConfirmation === 'function'
          ? metadata.requiresConfirmation(args)
          : metadata.requiresConfirmation);

        return { command, args, affectedElementIds: ids, changesDocument, requiresConfirmation };
      });

      return {
        validation: {
          proposalId: proposal.proposalId, status: 'valid', canvasRevision: snapshot.canvasRevision,
          requiresConfirmation: proposal.requiresConfirmation || commands.some(command => command.requiresConfirmation),
          commands: commands.map(({ command, affectedElementIds }) => ({
            commandInstanceId: command.commandInstanceId, status: 'valid',
            diff: `${command.commandId}${affectedElementIds.length ? ` (${affectedElementIds.join(', ')})` : ''}`,
          })),
        },
        commands,
      };
    } catch (error) {
      const failure = error instanceof DispatchError ? error : new DispatchError('INVALID_ARGUMENTS', 'Command arguments are invalid.');

      return rejected(proposal, snapshot.canvasRevision, 'rejected', failure.code, failure.message);
    }
  }
}
