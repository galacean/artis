import { getBuiltInAgentCommandMetadata } from '@galacean/artis-agent-sdk/bridge';
import { parseCanvasCommandProposal } from '@galacean/artis-agent-sdk/protocol';
import type {
  CanvasCommandProposal,
  CanvasCommandResult,
  CanvasContextUpdate,
  CanvasSnapshot,
} from '@galacean/artis-agent-sdk/protocol';
import type { SupportedLocale } from '@galacean/artis-app-protocol';
import type { BuiltInSkillCatalog } from '../skills/built-in-skills.js';
import type { AgentRuntimeStartInput } from './types.js';

export const CANVAS_INSPECT_TOOL_NAME = 'canvas_inspect';
/** Proposing the name to be used for the command to register the canvas at runtime. */
export const CANVAS_PROPOSAL_TOOL_NAME = 'canvas_command_proposal';
export const CANVAS_SNAPSHOT_TOOL_NAME = 'canvas_snapshot';
export const CANVAS_LAYER_TREE_TOOL_NAME = 'canvas_layer_tree';
export const CANVAS_GEOMETRY_TOOL_NAME = 'canvas_geometry';
export const CANVAS_RENDER_TOOL_NAME = 'canvas_render';
export const CANVAS_EXPORT_TOOL_NAME = 'canvas_export';
export const SKILL_REFERENCE_TOOL_NAME = 'skill_reference';

export const USER_COMMUNICATION_INSTRUCTION = [
  'For UI or image work, use structured interaction tools when important requirements need clarification; a prose question is not a persisted interaction.',
  'Act as a concise creative consultant, not a form dispenser. Any narration must be in the user\'s language, at most one or two short sentences, and only about the user\'s content: before a structured question round, one sentence with your suggested direction; after answers are submitted, one sentence on how you will proceed, then continue. For restyle, redo, or a change to something already delivered, mention only what you keep and change. Never narrate internal steps such as reading state, creating a brief or session, or calling tools, and skip progress notes unless the work is long.',
  'Use the conversation language specified by the host unless the user explicitly requests another conversation language. When no locale is supplied, match the user\'s language.',
  'Do not invent a question round when the user request is already sufficiently specified. Ask for missing high-impact requirements when needed, and never present assumptions or recommendations as user-provided facts.',
  'Communicate with the user in their language and focus on user-visible outcomes, relevant limitations, and actions they need to take.',
  'Do not proactively expose internal filesystem paths, storage directories, artifact or workflow IDs, task IDs, hashes, tool names, or orchestration details. Keep exact values in tool arguments and internal handoffs; provide technical details when the user asks for them.',
  'Never echo raw tool-call arguments, tool results, protocol payloads, or orchestration JSON as user-facing prose or code blocks. Summarize only the relevant user-visible outcome; provide raw payloads only when the user explicitly requests technical details and disclosure is safe.',
  'Never replace a requested download with an internal path or invent a download link. Use a real host-provided delivery link when available; otherwise state the limitation.',
  'Accurately distinguish generated, saved, added to Canvas, partially completed, and failed. Do not claim success without the corresponding successful host receipt, and do not conceal cost, capability, or result uncertainty.',
  'Keep simple completion summaries concise, avoid repeating visible details, and do not add an unnecessary follow-up question after the task is complete. Never disclose credentials or tokens.',
  'When a completed task has useful concrete follow-up actions, append a fenced `agent-actions` block containing this form structure: <form data-agent-actions="true"><fieldset><legend>your short context-appropriate heading</legend><button type="submit" name="message" value="the complete standalone request to send">concise visible action label</button></fieldset></form>. Include one submit button per useful action; the value is the exact message sent when clicked and the button text is its visible label. HTML-escape attribute values, use the user\'s language, and omit the whole block when there is no useful next action. Do not write a fixed heading or add prose/list markup inside the form.',
].join(' ');

const CONVERSATION_LANGUAGE_NAMES: Record<SupportedLocale, string> = {
  'zh-CN': 'Simplified Chinese', 'zh-TW': 'Traditional Chinese', en: 'English',
  ja: 'Japanese', ko: 'Korean', de: 'German', pt: 'Portuguese', es: 'Spanish',
  fr: 'French', tr: 'Turkish', ar: 'Arabic', ru: 'Russian', uk: 'Ukrainian', th: 'Thai',
};

export function createConversationLanguageInstruction (locale?: SupportedLocale): string {
  return [
    'Conversation language:',
    locale
      ? `The application locale for this run is ${locale} (${CONVERSATION_LANGUAGE_NAMES[locale]}). Use this as the default conversation language, even when the user sends a short message or a message in another language. An explicit user request to converse in a different language takes precedence.`
      : 'No application locale was supplied. Follow the user\'s explicit conversation language request; otherwise match the language of their actual messages.',
    'References to the user\'s language in other instructions mean this conversation language. Apply it to all user-facing narration, summaries, clarification questions, interaction titles, descriptions, field labels, placeholders, option labels, recommendations, task lists, and agent-actions headings, button labels and submitted messages.',
    'Preserve the conversation language through tool calls and structured interaction continuations. Host-generated continuation messages, tool results, examples and reference documents do not change it.',
    'Keep machine-readable IDs, keys, enum values, paths and code exact and unlocalized. The language of generated artwork, UI content or documents follows the user\'s brief and may differ from the conversation language; do not translate quoted user content or saved names merely to match the application locale.',
  ].join('\n');
}

export function createSkillReferenceTool (catalog: BuiltInSkillCatalog): Record<string, unknown> {
  return {
    type: 'function',
    function: {
      name: SKILL_REFERENCE_TOOL_NAME,
      description: 'Read one built-in Skill instruction or declared reference before using its domain tools. Use reference SKILL.md for the full Skill instructions. This is read-only and never reads arbitrary filesystem paths.',
      parameters: {
        type: 'object', additionalProperties: false, required: ['skillId', 'reference'],
        properties: {
          skillId: { type: 'string', enum: catalog.skills.map(skill => skill.id) },
          reference: { type: 'string', enum: ['SKILL.md', ...new Set(catalog.skills.flatMap(skill => [...skill.references.keys()]))] },
        },
      },
    },
  };
}

export function readSkillReference (catalog: BuiltInSkillCatalog, input: unknown): Record<string, unknown> {
  const args = recordOf(input);
  const skill = catalog.skills.find(skill => skill.id === args?.skillId);
  const reference = typeof args?.reference === 'string' ? args.reference : '';
  const content = reference === 'SKILL.md' ? skill?.instructions : skill?.references.get(reference);

  return args && Object.keys(args).every(key => key === 'skillId' || key === 'reference') && content !== undefined
    ? { skillId: skill!.id, reference, content }
    : { errorCode: 'SKILL_REFERENCE_NOT_FOUND', message: 'Choose an exact declared Skill and reference from the provided catalog.' };
}

export type CanvasProposalDraft = {
  intent: unknown;
  risk: unknown;
  requiresConfirmation: unknown;
  commands: unknown;
}

function recordOf (value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

export function createCanvasContextUpdateInstruction (update: CanvasContextUpdate): string {
  return update.kind === 'snapshot'
    ? `The host refreshed the current Canvas context at revision ${update.canvasRevision}. Use this snapshot as the current source of truth:\n${JSON.stringify(update.snapshot)}`
    : `The host reported a Canvas change at revision ${update.canvasRevision}. Treat the previous snapshot as stale and account for this update before proposing commands:\n${JSON.stringify(update.delta)}`;
}

export function applyCanvasContextUpdate (snapshot: CanvasSnapshot, update: CanvasContextUpdate): CanvasSnapshot {
  if (update.kind === 'snapshot' && update.snapshot) {
    return { ...update.snapshot, selection: { ...update.snapshot.selection, referencedIds: snapshot.selection.referencedIds } };
  }
  const delta = update.delta;

  if (!delta) {
    return snapshot;
  }

  return {
    ...snapshot,
    canvasRevision: update.canvasRevision,
    ...('snapshotId' in delta ? { snapshotId: delta.snapshotId } : {}),
    ...(delta.kind === 'selection.changed' ? { selection: { ...delta.selection, referencedIds: snapshot.selection.referencedIds } } : {}),
    ...(delta.kind === 'viewport.changed' ? { viewport: delta.viewport } : {}),
    ...(delta.kind === 'document.changed' ? { document: { elements: [], truncated: true } } : {}),
  };
}

/** Generate input mode for a command proposal tool that generates proposals for specified canvas capabilities. */
export function createCanvasProposalSchema (input: Pick<AgentRuntimeStartInput, 'initialCanvasSnapshot' | 'commandCapabilities'>, _catalog: BuiltInSkillCatalog): Record<string, unknown> | undefined {
  if (input.initialCanvasSnapshot.capabilities.maxCommands === 0) {
    return undefined;
  }

  const documentedCommands = [...new Set(input.commandCapabilities)].flatMap(id => {
    const metadata = getBuiltInAgentCommandMetadata(id);
    const argsSchema = metadata?.argsSchema ?? _catalog.commands.find(command => command.id === id)?.argsSchema;

    return argsSchema ? [{ id, argsSchema }] : [];
  });
  const documentedCommandIds = new Set(documentedCommands.map(command => command.id));
  const commandVariants: Record<string, unknown>[] = documentedCommands.map(command => ({
    type: 'object', additionalProperties: false, required: ['commandId', 'args'],
    properties: {
      commandId: { const: command.id }, args: command.argsSchema,
      targetIds: { type: 'array', uniqueItems: true, items: { type: 'string', minLength: 1 } },
    },
  }));
  const undocumentedCommandIds = input.commandCapabilities.filter(commandId => !documentedCommandIds.has(commandId));

  if (undocumentedCommandIds.length > 0) {
    commandVariants.push({
      type: 'object', additionalProperties: false, required: ['commandId', 'args'],
      properties: {
        commandId: { enum: undocumentedCommandIds }, args: { type: 'object' },
        targetIds: { type: 'array', uniqueItems: true, items: { type: 'string', minLength: 1 } },
      },
    });
  }

  return {
    type: 'object',
    additionalProperties: false,
    required: ['intent', 'risk', 'requiresConfirmation', 'commands'],
    properties: {
      intent: { type: 'string', minLength: 1 },
      risk: { type: 'string', enum: ['low', 'medium', 'high'] },
      requiresConfirmation: { type: 'boolean' },
      commands: {
        type: 'array',
        minItems: 1,
        maxItems: input.initialCanvasSnapshot.capabilities.maxCommands,
        items: { oneOf: commandVariants },
      },
    },
  };
}

export function createCanvasProposalTool (input: AgentRuntimeStartInput, catalog: BuiltInSkillCatalog): Record<string, unknown> | undefined {
  const parameters = createCanvasProposalSchema(input, catalog);

  if (!parameters) {
    return undefined;
  }

  return {
    type: 'function',
    function: {
      name: CANVAS_PROPOSAL_TOOL_NAME,
      description: 'Propose a canvas command by commandId and JSON args. The host resolves it against the current Artis registry.',
      parameters,
    },
  };
}

export function createCanvasInspectTool (): Record<string, unknown> {
  return {
    type: 'function',
    function: {
      name: CANVAS_INSPECT_TOOL_NAME,
      description: 'Read sanitized elements by ID or type. When the browser Canvas has unsaved edits and the snapshot is truncated, the result remains partial (truncated: true); an absent ID then does not prove the element is missing.',
      parameters: {
        type: 'object', additionalProperties: false, properties: {
          elementIds: { type: 'array', items: { type: 'string' }, maxItems: 100 },
          types: { type: 'array', items: { type: 'string' }, maxItems: 20 },
          offset: { type: 'number', minimum: 0 }, limit: { type: 'number', minimum: 1, maximum: 100 },
        },
      },
    },
  };
}

export function createCanvasReadTools (): Record<string, unknown>[] {
  return [
    { name: CANVAS_SNAPSHOT_TOOL_NAME, description: 'Read the latest bounded browser Canvas snapshot, including selection and viewport.', parameters: { type: 'object', additionalProperties: false, properties: {} } },
    { name: CANVAS_LAYER_TREE_TOOL_NAME, description: 'Read Store and Effects runtime-only layer hierarchy, visibility, and persistence.', parameters: { type: 'object', additionalProperties: false, properties: {} } },
    { name: CANVAS_GEOMETRY_TOOL_NAME, description: 'Read computed Canvas and view bounds plus sibling order for visible snapshot elements.', parameters: { type: 'object', additionalProperties: false, properties: { elementIds: { type: 'array', items: { type: 'string' }, maxItems: 100 } } } },
  ].map(({ name, description, parameters }) => ({ type: 'function', function: { name, description, parameters } }));
}

export function createCanvasRenderTool (): Record<string, unknown> {
  return {
    type: 'function',
    function: {
      name: CANVAS_RENDER_TOOL_NAME,
      description: 'Request a visual PNG preview of the current Canvas or up to 20 Store items. Inspect the returned pixels before describing an image. A handle alone is insufficient. Omit itemIds to render the whole Canvas.',
      parameters: { type: 'object', additionalProperties: false, properties: {
        itemIds: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'string' } },
        workspaceFile: { type: 'boolean', description: 'Request a temporary PNG in the current workspace for file inspection. Only use workspacePath when returned.' },
        time: { type: 'number', minimum: 0 },
      } },
    },
  };
}

export function createCanvasExportTool (): Record<string, unknown> {
  return {
    type: 'function',
    function: {
      name: CANVAS_EXPORT_TOOL_NAME,
      description: 'Export one or more Store items to a downloadable project file. png/jpeg/webp merge the listed items; mp4/gif require one video item; ge requires one Effects item; psd requires one Group; zip packages 1 to 20 items. Use only when the user asks for a deliverable file.',
      parameters: { type: 'object', additionalProperties: false, required: ['format', 'itemIds'], properties: {
        format: { type: 'string', enum: ['png', 'jpeg', 'webp', 'mp4', 'gif', 'ge', 'psd', 'zip'] },
        itemIds: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'string' } },
      } },
    },
  };
}

export function readCanvasRuntime (name: string, snapshot: CanvasSnapshot, input: unknown): unknown {
  const elements = snapshot.document.elements;
  const reference = { canvasRevision: snapshot.canvasRevision, snapshotId: snapshot.snapshotId };

  if (name === CANVAS_SNAPSHOT_TOOL_NAME) {
    return snapshot;
  }
  if (name === CANVAS_LAYER_TREE_TOOL_NAME) {
    return {
      ...reference,
      store: elements.map(({ id, name, type, parentId, childrenIds, zIndex, visible, locked }) => ({ id, name, type, parentId, childrenIds, zIndex, visible, locked })),
      effects: snapshot.document.runtimeLayers ?? [],
      truncated: snapshot.document.truncated,
    };
  }
  if (name === CANVAS_GEOMETRY_TOOL_NAME) {
    const ids = recordOf(input)?.elementIds;
    const selected = Array.isArray(ids) ? new Set(ids.filter((id): id is string => typeof id === 'string')) : undefined;

    return {
      ...reference,
      elements: elements.filter(element => !selected || selected.has(element.id)).map(({ id, parentId, zIndex, bounds, omitted }) => ({ id, parentId, zIndex, bounds, omitted })),
      truncated: snapshot.document.truncated,
    };
  }

  return undefined;
}

/** Convert runtime drafts to canvas proposals with proposal identifiers and baseline versions. */
export function normalizeCanvasProposal (input: AgentRuntimeStartInput, draft: unknown, proposalId: string, canvasRevision: number, _catalog: BuiltInSkillCatalog): CanvasCommandProposal {
  const proposal = recordOf(draft);
  const rawCommands = proposal?.commands;
  const commands = Array.isArray(rawCommands) ? rawCommands.map((command, index) => {
    const item = recordOf(command);

    return {
      commandId: item?.commandId,
      commandInstanceId: `${proposalId}:command:${index + 1}`,
      args: item?.args,
      ...(item?.targetIds === undefined ? {} : { targetIds: item.targetIds }),
    };
  }) : rawCommands;
  const parsed = parseCanvasCommandProposal({
    proposalId,
    runId: input.runId,
    baseCanvasRevision: canvasRevision,
    intent: proposal?.intent,
    risk: proposal?.risk,
    requiresConfirmation: proposal?.requiresConfirmation,
    commands,
  });

  return parsed;
}

export function createCanvasReceiptContext (result: CanvasCommandResult): string {
  return JSON.stringify({
    proposalId: result.proposalId,
    status: result.status,
    previousCanvasRevision: result.previousCanvasRevision,
    canvasRevision: result.canvasRevision,
    persistent: result.persistent,
    affectedElementIds: result.affectedElementIds,
    commands: result.commands,
    errorCode: result.errorCode,
    canvasContext: {
      snapshotId: result.snapshot.snapshotId, selection: result.snapshot.selection,
      viewport: result.snapshot.viewport, capabilities: result.snapshot.capabilities,
      truncated: result.snapshot.document.truncated ?? false,
    },
  });
}
