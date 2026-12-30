import { isResourceReference, parseResourceReference } from '@galacean/artis-app-protocol';
import { createHash, randomUUID } from 'node:crypto';
import { ProtocolValidationError } from '@galacean/artis-agent-sdk/protocol';
import {
  canonicalSerialize,
  parseCreativeBrief,
  parseInteractionRequest,
  parseInteractionRequestDraft,
  parseInteractionResponse,
  validateInteractionAnswers,
} from '@galacean/artis-app-protocol';
import type {
  InteractionRequest,
  InteractionRequestDraft,
  CreativeSessionSnapshot,
  CreativeScenarioId,
  InteractionResponse,
  FieldAnswer,
  CreativeBrief,
} from '@galacean/artis-app-protocol';
import type { AgentDatabase } from '../storage/database.js';

type SessionState = 'discovering' | 'awaiting_input' | 'executing' | 'delivered' | 'failed' | 'canceled'
/** The session and context of requirements used by the plugin to execute the creative task. */
export type CreativeExecutionContext = {
  sessionId: string;
  briefVersion: number;
  scenarioId?: CreativeScenarioId;
  requiredInputAssetPaths?: string[];
  confirmedFacts?: CreativeBrief['facts'];
}
type SessionRow = {
  id: string;
  project_id: string;
  conversation_id: string;
  scenario_id: CreativeScenarioId;
  scenario_version: number;
  state: SessionState;
  brief_version: number;
  pending_interaction_id: string | null;
  updated_at: number;
}

type InteractionRow = {
  id: string;
  session_id: string;
  project_id: string;
  conversation_id: string;
  source_run_id: string;
  interaction_version: number;
  brief_version: number;
  kind: 'collect';
  state: 'pending' | 'answered' | 'superseded' | 'canceled';
  request_json: string;
}

type CreativeSessionRow = SessionRow & {
  brief_content_hash: string;
  brief_content_json: string;
  runtime_context_json: string | null;
}

type InteractionHistoryRow = InteractionRow & {
  interaction_version: number;
  response_json: string | null;
}

/** Extract context to be passed to the executor from the creative conversation. */
export function toCreativeExecutionContext (sessionId: string, briefVersion: number, contentJSON: string, scenarios?: ReadonlyMap<string, CreativeScenario>): CreativeExecutionContext {
  const brief = parseCreativeBrief(JSON.parse(contentJSON));
  const scenario = scenarios?.get(brief.scenarioId);
  const referenceFact = brief.facts.find(fact => fact.key === 'inputAssetIds');

  return {
    sessionId,
    briefVersion,
    scenarioId: brief.scenarioId,
    ...scenario?.execution(brief),
    ...(referenceFact?.key === 'inputAssetIds' && referenceFact.value.length > 0
      ? { requiredInputAssetPaths: referenceFact.value }
      : {}),
  };
}

export type CreativeContinuationJob = {
  continuationId: string;
  responseId: string;
  sessionId: string;
  projectId: string;
  conversationId: string;
  scenarioId: CreativeScenarioId;
  interactionId: string;
  interactionVersion: number;
  interaction: InteractionRequest;
  briefVersion: number;
  sessionState: SessionState;
  response: InteractionResponse;
  runtimeContext?: unknown;
}

/** Errors are thrown when the generated conversation state does not match the expected state when the submission is made. */
export class CreativeSessionConflictError extends Error {
  constructor (
    readonly code: 'ACTIVE_SESSION_CONFLICT' | 'INTERACTION_STATE_CONFLICT' | 'BRIEF_VERSION_CONFLICT' | 'REQUEST_ID_CONFLICT',
    message: string = code,
  ) {
    super(message);
    this.name = 'CreativeSessionConflictError';
  }
}

const CREATIVE_VALIDATION_ERROR_PATTERN = /^(Creative Brief|Interaction|Required field|Unknown field|Answer type|Invalid option|Option count|Text length|Number |Quantity |Minimum value|Creative Brief scenario|pageId must be unique|fieldId must be unique|factKey must be unique|option id must be unique)/;

export function classifyCreativeError (error: unknown): { status: number; code: string; message: string } | undefined {
  if (error instanceof CreativeSessionConflictError) {
    const message = error.code === 'INTERACTION_STATE_CONFLICT'
      ? 'A new interaction requires a discovering session with no pending interaction. Read the current session; if it is delivered, update its brief with the current expectedBriefVersion before requesting an interaction.'
      : error.code === 'BRIEF_VERSION_CONFLICT'
        ? 'The creative brief changed. Read the current session and retry with its latest briefVersion.'
        : error.message;

    return { status: 409, code: error.code, message };
  }
  if (error instanceof ProtocolValidationError) {
    const code = error.message.startsWith('CreativeBrief invalid') ? 'CREATIVE_BRIEF_INVALID' : 'INTERACTION_INVALID';

    return { status: 400, code, message: error.message };
  }
  if (error instanceof Error && error.message === 'Creative session not found.') {
    return {
      status: 404,
      code: 'CREATIVE_SESSION_NOT_FOUND',
      message: 'Creative session not found. Call creative_read to get an active sessionId, or call creative_update_brief without sessionId to create a new session before calling interaction_request.',
    };
  }
  if (error instanceof Error && error.message === 'Interaction not found.') {
    return { status: 404, code: 'INTERACTION_NOT_FOUND', message: error.message };
  }
  if (error instanceof Error && CREATIVE_VALIDATION_ERROR_PATTERN.test(error.message)) {
    return { status: 400, code: 'INTERACTION_INVALID', message: error.message };
  }

  return undefined;
}

/** @hidden */
export function hash (value: unknown): string {
  return createHash('sha256').update(canonicalSerialize(value)).digest('hex');
}

/** @hidden */
export function isSqliteUniqueConstraintError (error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'SQLITE_CONSTRAINT_UNIQUE';
}

type Field = InteractionRequest['pages'][number]['fields'][number];
/** Define the scenario for custom creation workflows. */
export interface CreativeScenario {
  factSchemas: Record<string, Record<string, unknown>>;
  validateFact(key: string, value: unknown, index: number): void;
  execution(brief: CreativeBrief): Partial<CreativeExecutionContext>;
  accepts(field: Field): boolean | undefined;
  answer(field: Field, value: FieldAnswer['value'], responseId: string): BriefFact | undefined;
  canConsult(brief: CreativeBrief, request: InteractionRequest, fields: Field[], runtime: unknown): boolean;
  ready(brief: CreativeBrief, answers: BriefFact[]): boolean;
}

type BriefFact = CreativeBrief['facts'][number]

const STRING_FACT_KEYS = new Set(['goal', 'purpose', 'audience', 'visualDirection', 'subject', 'copy', 'size', 'aspectRatio']);
const STRING_ARRAY_FACT_KEYS = new Set(['contentFocus', 'constraints']);

function canMapInteractionField (field: InteractionRequest['pages'][number]['fields'][number]): boolean {
  if (field.factKey === 'quantity') {
    return field.type === 'number';
  }
  if (field.factKey === 'constraints' && field.type === 'boolean') {
    return true;
  }

  return STRING_FACT_KEYS.has(field.factKey)
    ? field.type === 'single-select' || field.type === 'text' || field.type === 'textarea' || field.type === 'content-review'
    : STRING_ARRAY_FACT_KEYS.has(field.factKey)
      ? field.type === 'single-select' || field.type === 'multi-select' || field.type === 'text' || field.type === 'textarea' || field.type === 'content-review'
      : false;
}

function answerToFact (request: Extract<InteractionRequest, { kind: 'collect' }>, answer: FieldAnswer, responseId: string, scenario?: CreativeScenario): BriefFact | undefined {
  const field = request.pages.flatMap(page => page.fields).find(candidate => candidate.fieldId === answer.fieldId);

  if (!field) {
    return undefined;
  }
  const base = { source: 'user-answer' as const, responseId, needsConfirmation: false };
  const { value } = answer;
  const labelOf = (id: string): string | undefined => 'options' in field ? field.options.find(option => option.id === id)?.label : undefined;

  const mapped = scenario?.answer(field, value, responseId);

  if (mapped) { return mapped; }
  if (field.factKey === 'quantity' && value.kind === 'number') {
    return { ...base, key: 'quantity', value: value.value };
  }
  if (field.factKey === 'constraints' && value.kind === 'boolean') {
    return { ...base, key: 'constraints', value: [`${field.label}: ${value.value ? '是' : '否'}`] };
  }
  if (STRING_FACT_KEYS.has(field.factKey)) {
    const text = value.kind === 'option' ? labelOf(value.optionId) : value.kind === 'custom' || value.kind === 'text' ? value.value.trim() : undefined;

    return text ? { ...base, key: field.factKey as 'goal', value: text } : undefined;
  }
  if (STRING_ARRAY_FACT_KEYS.has(field.factKey)) {
    const items = value.kind === 'option' ? [labelOf(value.optionId)].filter((label): label is string => !!label)
      : value.kind === 'options' ? value.optionIds.map(labelOf).filter((label): label is string => !!label)
      : value.kind === 'custom' || value.kind === 'text' ? [value.value.trim()].filter(Boolean) : [];

    return items.length > 0 ? { ...base, key: field.factKey as 'contentFocus' | 'constraints', value: items } : undefined;
  }

  return undefined;
}

/** The plugin reads and advances the host service of the creative conversation. */
export class CreativeSessionService {
  private readonly scenarios = new Map<string, CreativeScenario>();

  registerScenario(id: string, scenario: CreativeScenario) {
    if (id === 'image' || this.scenarios.has(id)) { throw new Error('Duplicate creative scenario: ' + id); }
    this.scenarios.set(id, scenario);

    return () => { this.scenarios.delete(id); };
  }

  private parseSubmission(input: unknown) {
    const brief = parseCreativeBrief(input);
    const scenario = this.scenario(brief.scenarioId);

    if (scenario) {
      brief.facts.forEach((fact, index) => {
        if (fact.key.includes('.')) { scenario.validateFact(fact.key, fact.value, index); }
      });
    }

    return brief;
  }

  private scenario(id: string) {
    if (id === 'image') { return; }
    const scenario = this.scenarios.get(id);

    if (!scenario) { throw new CreativeSessionConflictError('INTERACTION_STATE_CONFLICT', 'This creative plugin is disabled.'); }

    return scenario;
  }

  constructor (
    private readonly database: AgentDatabase,
    private readonly cancelMediaTasks?: (sessionId: string, briefVersion: number) => void,
  ) { }

  createDirectMediaSession (input: {
    projectId: string;
    conversationId: string;
    brief: unknown;
    clientRequestId: string;
  }): { sessionId: string; briefVersion: number; briefHash: string; scenarioId: 'image' } {
    const parsedBrief = parseCreativeBrief(input.brief);

    if (parsedBrief.scenarioId !== 'image') {
      throw new Error('Direct media sessions require an image brief.');
    }
    const brief = parsedBrief.facts.some(fact => fact.key === 'quantity')
      ? parsedBrief
      : parseCreativeBrief({ ...parsedBrief, facts: [...parsedBrief.facts, { key: 'quantity', value: 1, source: 'user-explicit', needsConfirmation: false }] });
    const briefHash = hash(brief);
    const sessionId = `session-direct-${hash({ projectId: input.projectId, conversationId: input.conversationId, clientRequestId: input.clientRequestId })}`;
    const existing = this.database.db.prepare(`SELECT s.project_id, s.conversation_id, b.content_hash
      FROM creative_sessions s JOIN creative_briefs b ON b.session_id = s.id AND b.brief_version = 1 WHERE s.id = ?`).get(sessionId) as {
        project_id: string; conversation_id: string; content_hash: string;
      } | undefined;

    if (existing) {
      if (existing.project_id !== input.projectId || existing.conversation_id !== input.conversationId || existing.content_hash !== briefHash) {
        throw new CreativeSessionConflictError('REQUEST_ID_CONFLICT');
      }

      return { sessionId, briefVersion: 1, briefHash, scenarioId: 'image' };
    }
    this.cancelActiveSessionForDirectRequest(input.projectId, input.conversationId, 'image');
    const session = this.createSession({
      sessionId,
      projectId: input.projectId,
      conversationId: input.conversationId,
      scenarioId: 'image',
      scenarioVersion: 1,
      initialBrief: brief,
    });
    const now = Date.now();

    this.database.db.prepare(`UPDATE creative_sessions SET state = 'executing', updated_at = ? WHERE id = ? AND state = 'discovering'`).run(now, session.sessionId);

    return { sessionId: session.sessionId, briefVersion: session.briefVersion, briefHash: session.contentHash, scenarioId: 'image' };
  }

  completeExecution (context: CreativeExecutionContext, state: 'delivered' | 'failed' | 'canceled'): 'delivered' | 'failed' | 'canceled' | false {
    const session = this.database.db.prepare(`SELECT scenario_id FROM creative_sessions
      WHERE id = ? AND brief_version = ? AND state = 'executing'`).get(context.sessionId, context.briefVersion) as { scenario_id: string } | undefined;

    if (!session) {
      return false;
    }
    let finalState = state;

    if (session.scenario_id === 'image' && state === 'delivered') {
      const brief = this.database.db.prepare('SELECT content_json FROM creative_briefs WHERE session_id = ? AND brief_version = ?')
        .get(context.sessionId, context.briefVersion) as { content_json: string } | undefined;
      const quantity = brief ? parseCreativeBrief(JSON.parse(brief.content_json)).facts.find(fact => fact.key === 'quantity') : undefined;

      if (!quantity || quantity.key !== 'quantity' || quantity.needsConfirmation ||
          quantity.source !== 'user-answer' && quantity.source !== 'user-explicit') {
        return false;
      }
      const progress = this.database.db.prepare(`SELECT COUNT(*) AS attempted,
          SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN status IN ('queued', 'running') THEN 1 ELSE 0 END) AS active
        FROM media_tasks WHERE creative_session_id = ? AND creative_brief_version = ?`)
        .get(context.sessionId, context.briefVersion) as { attempted: number; completed: number | null; active: number | null };

      if ((progress.active ?? 0) > 0 || progress.attempted < quantity.value) {
        return false;
      }

      finalState = (progress.completed ?? 0) >= quantity.value ? 'delivered' : 'failed';
    }

    const now = Date.now();
    const transaction = this.database.db.transaction(() => {
      const updated = this.database.db.prepare(`UPDATE creative_sessions SET state = ?, pending_interaction_id = NULL, updated_at = ?
        WHERE id = ? AND brief_version = ? AND state = 'executing'`)
        .run(finalState, now, context.sessionId, context.briefVersion).changes === 1;

      if (updated && finalState !== 'delivered') {
        this.database.db.prepare(`UPDATE interactions SET state = 'canceled', updated_at = ?, resolved_at = ?
          WHERE session_id = ? AND state = 'pending'`).run(now, now, context.sessionId);
        this.database.db.prepare(`DELETE FROM continuation_outbox WHERE session_id = ? AND state = 'pending'`).run(context.sessionId);
      }

      return updated;
    });
    const updated = transaction();

    if (updated && finalState !== 'delivered') {
      this.cancelMediaTasks?.(context.sessionId, context.briefVersion);
    }

    return updated ? finalState : false;
  }

  cancelConversation (projectId: string, conversationId: string): void {
    const sessions = this.database.db.prepare(`SELECT id, brief_version FROM creative_sessions
      WHERE project_id = ? AND conversation_id = ? AND state IN ('discovering', 'awaiting_input', 'executing')`)
      .all(projectId, conversationId) as { id: string; brief_version: number }[];

    this.cancelSessions(sessions, 'canceled');
  }

  listSessions (projectId: string, conversationId: string): CreativeSessionSnapshot[] {
    const rows = this.database.db.prepare(`SELECT s.*, b.content_hash AS brief_content_hash, b.content_json AS brief_content_json
      FROM creative_sessions s JOIN creative_briefs b ON b.session_id = s.id AND b.brief_version = s.brief_version
      WHERE s.project_id = ? AND s.conversation_id = ? ORDER BY s.updated_at DESC`)
      .all(projectId, conversationId) as CreativeSessionRow[];

    return rows.map(row => {
      const interactions = this.database.db.prepare(`SELECT i.*, r.response_json FROM interactions i
        LEFT JOIN interaction_responses r ON r.id = (
          SELECT latest.id FROM interaction_responses latest WHERE latest.interaction_id = i.id ORDER BY latest.created_at DESC LIMIT 1
        ) WHERE i.session_id = ? AND i.kind = 'collect' ORDER BY i.created_at ASC`).all(row.id) as InteractionHistoryRow[];

      const brief = parseCreativeBrief(JSON.parse(row.brief_content_json));

      return {
        sessionId: row.id,
        scenarioId: row.scenario_id,
        scenarioVersion: row.scenario_version,
        state: row.state,
        briefVersion: row.brief_version,
        briefHash: row.brief_content_hash,
        brief,
        interactions: interactions.map(interaction => ({
          request: parseInteractionRequest(JSON.parse(interaction.request_json)),
          state: interaction.state,
          ...(interaction.response_json ? { response: parseInteractionResponse(JSON.parse(interaction.response_json)) } : {}),
        })),
        ...(row.scenario_id === 'image' ? { executionProgress: this.getImageExecutionProgress(row.id, row.brief_version, brief) } : {}),
        updatedAt: row.updated_at,
      };
    });
  }

  updateBrief (input: {
    sessionId: string;
    projectId: string;
    conversationId: string;
    expectedBriefVersion: number;
    content: unknown;
  }): { briefVersion: number; contentHash: string } {
    const session = this.database.db.prepare('SELECT * FROM creative_sessions WHERE id = ?').get(input.sessionId) as SessionRow | undefined;

    if (!session || session.project_id !== input.projectId || session.conversation_id !== input.conversationId || session.brief_version !== input.expectedBriefVersion) {
      throw new CreativeSessionConflictError('BRIEF_VERSION_CONFLICT');
    }
    const brief = this.parseSubmission(input.content);

    if (brief.scenarioId !== session.scenario_id || brief.scenarioVersion !== session.scenario_version) {
      throw new ProtocolValidationError(`CreativeBrief invalid at scenarioId: scenario does not match its session (${session.scenario_id}). A brief cannot change its session's scenario; finish or cancel the active session first.`);
    }
    const nextVersion = session.brief_version + 1;
    const contentHash = hash(brief);
    const now = Date.now();
    const transaction = this.database.db.transaction(() => {
      if (session.pending_interaction_id) {
        this.database.db.prepare(`UPDATE interactions SET state = 'superseded', updated_at = ?, resolved_at = ?
          WHERE id = ? AND state = 'pending'`).run(now, now, session.pending_interaction_id);
      }
      this.database.db.prepare(`INSERT INTO creative_briefs
        (session_id, brief_version, content_hash, content_json, created_at) VALUES (?, ?, ?, ?, ?)`)
        .run(session.id, nextVersion, contentHash, canonicalSerialize(brief), now);
      const updated = this.database.db.prepare(`UPDATE creative_sessions
        SET brief_version = ?, state = 'discovering', pending_interaction_id = NULL, updated_at = ?
        WHERE id = ? AND brief_version = ?`).run(nextVersion, now, session.id, input.expectedBriefVersion);

      if (updated.changes !== 1) {
        throw new CreativeSessionConflictError('BRIEF_VERSION_CONFLICT');
      }
    });

    transaction();

    return { briefVersion: nextVersion, contentHash };
  }

  createSession (input: {
    sessionId?: string;
    projectId: string;
    conversationId: string;
    scenarioId: string;
    scenarioVersion: number;
    initialBrief: unknown;
    runtimeContext?: unknown;
  }): { sessionId: string; briefVersion: number; contentHash: string } {
    const brief = this.parseSubmission(input.initialBrief);

    if (brief.scenarioId !== input.scenarioId || brief.scenarioVersion !== input.scenarioVersion) {
      throw new Error('Creative Brief scenario does not match its session.');
    }
    const sessionId = input.sessionId ?? `creative-${randomUUID()}`;
    const now = Date.now();
    const contentHash = hash(brief);
    const transaction = this.database.db.transaction(() => {
      this.database.db.prepare(`INSERT INTO creative_sessions
        (id, project_id, conversation_id, scenario_id, scenario_version, state, brief_version, runtime_context_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'discovering', 1, ?, ?, ?)`).run(
        sessionId, input.projectId, input.conversationId, input.scenarioId, input.scenarioVersion,
        input.runtimeContext === undefined ? null : canonicalSerialize(input.runtimeContext), now, now,
      );
      this.database.db.prepare(`INSERT INTO creative_briefs
        (session_id, brief_version, content_hash, content_json, created_at) VALUES (?, 1, ?, ?, ?)`)
        .run(sessionId, contentHash, canonicalSerialize(brief), now);
    });

    transaction();

    return { sessionId, briefVersion: 1, contentHash };
  }

  cancelActiveSessionForDirectRequest (projectId: string, conversationId: string, scenarioId: string): void {
    const sessions = this.database.db.prepare(`SELECT id, brief_version FROM creative_sessions
      WHERE project_id = ? AND conversation_id = ? AND scenario_id = ?
        AND state IN ('discovering', 'awaiting_input', 'executing')`).all(projectId, conversationId, scenarioId) as { id: string; brief_version: number }[];

    this.cancelSessions(sessions, 'superseded');
  }

  private cancelSessions (sessions: { id: string; brief_version: number }[], interactionState: 'canceled' | 'superseded'): void {
    const now = Date.now();
    const transaction = this.database.db.transaction(() => {
      for (const session of sessions) {
        this.database.db.prepare(`UPDATE creative_sessions SET state = 'canceled', pending_interaction_id = NULL, updated_at = ?
          WHERE id = ? AND state IN ('discovering', 'awaiting_input', 'executing')`).run(now, session.id);
        this.database.db.prepare(`UPDATE interactions SET state = ?, updated_at = ?, resolved_at = ?
          WHERE session_id = ? AND state = 'pending'`).run(interactionState, now, now, session.id);
        this.database.db.prepare(`DELETE FROM continuation_outbox WHERE session_id = ? AND state = 'pending'`).run(session.id);
      }
    });

    transaction();
    sessions.forEach(session => this.cancelMediaTasks?.(session.id, session.brief_version));
  }

  assertNoActiveSession (projectId: string, conversationId: string): void {
    const active = this.database.db.prepare(`SELECT scenario_id FROM creative_sessions
      WHERE project_id = ? AND conversation_id = ? AND state IN ('discovering', 'awaiting_input', 'executing')
      LIMIT 1`).get(projectId, conversationId) as { scenario_id: string } | undefined;

    if (active) {
      throw new CreativeSessionConflictError(
        'ACTIVE_SESSION_CONFLICT',
        `Cannot start a new workflow while an active ${active.scenario_id} creative session exists. Finish or cancel that session first.`,
      );
    }
  }

  requestInteraction (input: {
    sessionId: string;
    projectId: string;
    conversationId: string;
    sourceRunId: string;
    request: InteractionRequestDraft;
    runtimeContext?: unknown;
  }): InteractionRequest {
    const session = this.database.db.prepare('SELECT * FROM creative_sessions WHERE id = ?').get(input.sessionId) as SessionRow | undefined;

    if (!session || session.project_id !== input.projectId || session.conversation_id !== input.conversationId) {
      throw new Error('Creative session not found.');
    }
    const draft = parseInteractionRequestDraft(input.request);
    const interactionId = `interaction-${randomUUID()}`;
    const request = parseInteractionRequest({
      ...draft,
      protocol: 'artis-interaction',
      version: 1,
      interactionId,
      interactionVersion: 1,
      sessionId: session.id,
      projectId: session.project_id,
      conversationId: session.conversation_id,
      sourceRunId: input.sourceRunId,
      briefVersion: session.brief_version,
    });

    const fields = request.pages.flatMap(page => page.fields);
    const scenario = this.scenario(session.scenario_id);
    const unsupportedField = fields.find(field => !(scenario?.accepts(field) ?? canMapInteractionField(field)));

    if (unsupportedField) {
      throw new Error(`Interaction field ${unsupportedField.factKey} cannot be represented in the ${session.scenario_id} CreativeBrief. Do not remap it to another fact key; use the matching domain workflow for fields outside the brief schema.`);
    }
    const currentBriefRow = this.database.db.prepare(`SELECT content_json FROM creative_briefs
      WHERE session_id = ? AND brief_version = ?`).get(session.id, session.brief_version) as { content_json: string } | undefined;

    if (!currentBriefRow) {
      throw new CreativeSessionConflictError('BRIEF_VERSION_CONFLICT');
    }
    const currentBrief = parseCreativeBrief(JSON.parse(currentBriefRow.content_json));
    const allowDuringExecution = scenario?.canConsult(currentBrief, request, fields, input.runtimeContext) ?? false;

    if (session.pending_interaction_id || session.state !== 'discovering' && !(session.state === 'executing' && allowDuringExecution)) {
      throw new CreativeSessionConflictError('INTERACTION_STATE_CONFLICT');
    }
    const now = Date.now();
    const transaction = this.database.db.transaction(() => {
      this.database.db.prepare(`INSERT INTO interactions
        (id, session_id, project_id, conversation_id, source_run_id, interaction_version, brief_version, kind, state, request_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?, 'pending', ?, ?, ?)`).run(
        interactionId, session.id, session.project_id, session.conversation_id, input.sourceRunId,
        session.brief_version, request.kind, canonicalSerialize(request), now, now,
      );
      this.database.db.prepare(`UPDATE creative_sessions SET state = 'awaiting_input', pending_interaction_id = ?,
        runtime_context_json = COALESCE(?, runtime_context_json), updated_at = ?
        WHERE id = ? AND brief_version = ? AND pending_interaction_id IS NULL`).run(
        interactionId,
        input.runtimeContext === undefined ? null : canonicalSerialize(input.runtimeContext),
        now,
        session.id,
        session.brief_version,
      );
    });

    transaction();

    return request;
  }

  getInteraction (projectId: string, conversationId: string, interactionId: string): { request: InteractionRequest; state: InteractionRow['state']; response?: unknown } | undefined {
    const row = this.database.db.prepare(`SELECT i.*, (SELECT r.response_json FROM interaction_responses r
      WHERE r.interaction_id = i.id ORDER BY r.created_at DESC LIMIT 1) AS response_json
      FROM interactions i WHERE i.id = ? AND i.project_id = ? AND i.conversation_id = ?`).get(interactionId, projectId, conversationId) as (InteractionRow & { response_json: string | null }) | undefined;

    return row ? {
      request: parseInteractionRequest(JSON.parse(row.request_json)),
      state: row.state,
      ...(row.response_json ? { response: JSON.parse(row.response_json) as unknown } : {}),
    } : undefined;
  }

  /** @hidden */
  markContinuationDelivered (continuationId: string): boolean {
    return this.database.db.prepare(`UPDATE continuation_outbox SET state = 'delivered', delivered_at = ?
      WHERE id = ? AND state = 'pending'`).run(Date.now(), continuationId).changes === 1;
  }

  getContinuationJob (continuationId: string): CreativeContinuationJob | undefined {
    const row = this.database.db.prepare(`SELECT o.id AS continuation_id, o.response_id, o.payload_json,
      s.id AS session_id, s.project_id, s.conversation_id, s.scenario_id, s.runtime_context_json, s.state AS session_state, s.brief_version,
      i.id AS interaction_id, i.interaction_version, i.request_json, r.response_json
      FROM continuation_outbox o
      JOIN creative_sessions s ON s.id = o.session_id
      JOIN interaction_responses r ON r.id = o.response_id
      JOIN interactions i ON i.id = r.interaction_id
      WHERE o.id = ? AND s.state IN ('discovering', 'awaiting_input', 'executing')`).get(continuationId) as {
        continuation_id: string;
        response_id: string;
        payload_json: string;
        session_id: string;
        project_id: string;
        conversation_id: string;
        scenario_id: CreativeScenarioId;
        runtime_context_json: string | null;
        session_state: SessionState;
        brief_version: number;
        interaction_id: string;
        interaction_version: number;
        request_json: string;
        response_json: string;
      } | undefined;

    if (!row) {
      return undefined;
    }

    return {
      continuationId: row.continuation_id,
      responseId: row.response_id,
      sessionId: row.session_id,
      projectId: row.project_id,
      conversationId: row.conversation_id,
      scenarioId: row.scenario_id,
      interactionId: row.interaction_id,
      interactionVersion: row.interaction_version,
      interaction: parseInteractionRequest(JSON.parse(row.request_json)),
      briefVersion: row.brief_version,
      sessionState: row.session_state,
      response: JSON.parse(row.response_json) as InteractionResponse,
      ...(row.runtime_context_json ? { runtimeContext: JSON.parse(row.runtime_context_json) as unknown } : {}),
    };
  }

  listPendingContinuations (): CreativeContinuationJob[] {
    const rows = this.database.db.prepare(`SELECT id FROM continuation_outbox WHERE state = 'pending' ORDER BY created_at ASC`).all() as { id: string }[];

    return rows.flatMap(row => {
      const job = this.getContinuationJob(row.id);

      return job ? [job] : [];
    });
  }

  findCreativeExecutionContext (projectId: string, conversationId: string): CreativeExecutionContext | undefined {
    const active = this.database.db.prepare(`SELECT s.id, s.brief_version, b.content_json FROM creative_sessions s
      JOIN creative_briefs b ON b.session_id = s.id AND b.brief_version = s.brief_version
      WHERE s.project_id = ? AND s.conversation_id = ? AND s.state = 'executing'
      ORDER BY s.updated_at DESC LIMIT 1`).get(projectId, conversationId) as { id: string; brief_version: number; content_json: string } | undefined;

    if (active) {
      return toCreativeExecutionContext(active.id, active.brief_version, active.content_json, this.scenarios);
    }
    const stale = this.database.db.prepare(`SELECT s.id, s.brief_version, s.state, b.content_json
      FROM creative_sessions s JOIN creative_briefs b ON b.session_id = s.id AND b.brief_version = s.brief_version
      WHERE s.project_id = ? AND s.conversation_id = ? AND s.scenario_id = 'image' AND s.state IN ('delivered', 'failed')
        AND NOT EXISTS (SELECT 1 FROM creative_sessions active WHERE active.project_id = s.project_id
          AND active.conversation_id = s.conversation_id AND active.state IN ('discovering', 'awaiting_input', 'executing'))
      ORDER BY s.updated_at DESC LIMIT 1`).get(projectId, conversationId) as {
        id: string; brief_version: number; state: SessionState; content_json: string;
      } | undefined;

    if (!stale) {
      return undefined;
    }
    const brief = parseCreativeBrief(JSON.parse(stale.content_json));
    const quantity = brief.facts.find(fact => fact.key === 'quantity');

    if (!quantity || quantity.key !== 'quantity' || quantity.needsConfirmation ||
        quantity.source !== 'user-answer' && quantity.source !== 'user-explicit') {
      return undefined;
    }
    const taskProgress = this.database.db.prepare(`SELECT
        SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status IN ('queued', 'running') THEN 1 ELSE 0 END) AS active
      FROM media_tasks WHERE creative_session_id = ? AND creative_brief_version = ?`)
      .get(stale.id, stale.brief_version) as { completed: number | null; active: number | null };
    const completedCount = Math.min(quantity.value, taskProgress.completed ?? 0);

    if ((taskProgress.active ?? 0) > 0 || completedCount >= quantity.value) {
      return undefined;
    }
    const restored = this.database.db.prepare(`UPDATE creative_sessions SET state = 'executing', updated_at = ?
      WHERE id = ? AND state = ?`).run(Date.now(), stale.id, stale.state);

    return restored.changes === 1 ? toCreativeExecutionContext(stale.id, stale.brief_version, stale.content_json, this.scenarios) : undefined;
  }

  private getImageExecutionProgress (sessionId: string, briefVersion: number, brief: CreativeBrief): CreativeSessionSnapshot['executionProgress'] {
    const quantity = brief.facts.find(fact => fact.key === 'quantity');

    if (!quantity || quantity.key !== 'quantity' || quantity.needsConfirmation ||
        quantity.source !== 'user-answer' && quantity.source !== 'user-explicit') {
      return undefined;
    }
    const rows = this.database.db.prepare(`SELECT m.request_json, m.file_json FROM media_tasks m
      WHERE creative_session_id = ? AND creative_brief_version = ? AND status = 'done' AND file_json IS NOT NULL
    ORDER BY m.created_at ASC, m.rowid ASC`).all(sessionId, briefVersion) as { request_json: string; file_json: string }[];
    const completedAssets = rows.flatMap(row => {
      const request = JSON.parse(row.request_json) as { assetName?: string };
      const file = JSON.parse(row.file_json) as { path?: string };

      return typeof request.assetName === 'string' && typeof file.path === 'string'
        ? [{ assetName: request.assetName, path: file.path }]
        : [];
    });
    const completedCount = Math.min(quantity.value, rows.length);

    return {
      requestedCount: quantity.value,
      completedCount,
      remainingCount: quantity.value - completedCount,
      completedAssets,
    };
  }

  findRecentDeliveredImageAssets (projectId: string, conversationId: string, limit: number): { path: string; assetName: string }[] {
    const latestImage = this.listSessions(projectId, conversationId).find(session =>
      session.scenarioId === 'image' && session.state === 'delivered' && (session.executionProgress?.completedAssets.length ?? 0) > 0,
    );

    if (!latestImage?.executionProgress) {
      return [];
    }

    return latestImage.executionProgress.completedAssets
      .filter(asset => isResourceReference(asset.path) && parseResourceReference(asset.path)?.extension === 'png')
      .slice(0, limit)
      .map(({ path, assetName }) => ({ path, assetName }));
  }

  /** Folds collect answers into a new brief version and starts execution once the brief is actionable. */
  private applyAnswersToBrief (
    session: SessionRow,
    request: Extract<InteractionRequest, { kind: 'collect' }>,
    answers: FieldAnswer[],
    responseId: string,
    now: number,
  ): { briefVersion: number; contentHash: string; executionReady: boolean } | undefined {
    const scenario = this.scenario(session.scenario_id);
    const answered = answers.flatMap(answer => {
      const fact = answerToFact(request, answer, responseId, scenario);

      if (fact) {
        return [fact];
      }
      const value = answer.value;

      if ((value.kind === 'text' || value.kind === 'custom') && value.value.trim().length === 0) {
        return [];
      }
      throw new Error(`Answer type for fieldId ${answer.fieldId} cannot be represented in the creative brief.`);
    });
    const row = this.database.db.prepare('SELECT content_json FROM creative_briefs WHERE session_id = ? AND brief_version = ?')
      .get(session.id, session.brief_version) as { content_json: string } | undefined;

    if (!row) {
      throw new CreativeSessionConflictError('BRIEF_VERSION_CONFLICT');
    }
    const current = parseCreativeBrief(JSON.parse(row.content_json));
    const selectedShotField = request.pages.flatMap(page => page.fields).find(field => field.factKey === 'contentFocus' && field.type === 'multi-select');
    const selectedShots = selectedShotField ? answered.find(fact => fact.key === 'contentFocus' && Array.isArray(fact.value)) : undefined;
    const selectedShotCount = selectedShots?.key === 'contentFocus' ? selectedShots.value.length : undefined;
    const hasSubmittedQuantity = answered.some(fact => fact.key === 'quantity');
    const effectiveAnswers = session.scenario_id === 'image' && selectedShotCount !== undefined && !hasSubmittedQuantity
      ? [...answered, {
        key: 'quantity' as const, value: selectedShotCount, source: 'user-answer' as const,
        responseId, needsConfirmation: false,
      }]
      : answered;
    const answeredKeys = new Set(effectiveAnswers.map(fact => fact.key));
    const brief = this.parseSubmission({ ...current, facts: [...current.facts.filter(fact => !answeredKeys.has(fact.key)), ...effectiveAnswers] });
    const changed = effectiveAnswers.length > 0;
    const briefVersion = changed ? session.brief_version + 1 : session.brief_version;
    const contentHash = hash(brief);
    let executionReady: boolean;

    if (scenario) {
      executionReady = scenario.ready(brief, effectiveAnswers);
    } else {
      const confirmedQuantity = brief.facts.find(fact => fact.key === 'quantity');

      executionReady = confirmedQuantity?.key === 'quantity' && !confirmedQuantity.needsConfirmation &&
        (confirmedQuantity.source === 'user-answer' || confirmedQuantity.source === 'user-explicit');
    }
    if (!changed && !executionReady) {
      return undefined;
    }

    if (changed) {
      this.database.db.prepare(`INSERT INTO creative_briefs (session_id, brief_version, content_hash, content_json, created_at)
        VALUES (?, ?, ?, ?, ?)`).run(session.id, briefVersion, contentHash, canonicalSerialize(brief), now);
    }

    return { briefVersion, contentHash, executionReady };
  }

  submitResponse (projectId: string, conversationId: string, input: unknown): { responseId: string; state: InteractionRow['state']; continuationId?: string; replayed: boolean } {
    const response = parseInteractionResponse(input);
    const requestHash = hash(response);
    const responseId = `response-${randomUUID()}`;
    const continuationId = `continuation-${randomUUID()}`;
    const now = Date.now();
    let canceledSession: { sessionId: string; briefVersion: number } | undefined;
    const transaction = this.database.db.transaction(() => {
      const interaction = this.database.db.prepare(`SELECT * FROM interactions
        WHERE id = ? AND project_id = ? AND conversation_id = ?`).get(response.interactionId, projectId, conversationId) as InteractionRow | undefined;

      if (!interaction) {
        throw new Error('Interaction not found.');
      }
      const previous = this.database.db.prepare(`SELECT id, request_hash, action FROM interaction_responses
        WHERE interaction_id = ? AND client_request_id = ?`).get(interaction.id, response.clientRequestId) as { id: string; request_hash: string; action: string } | undefined;

      if (previous) {
        if (previous.request_hash !== requestHash) {
          throw new CreativeSessionConflictError('REQUEST_ID_CONFLICT');
        }
        const outbox = this.database.db.prepare('SELECT id FROM continuation_outbox WHERE response_id = ?').get(previous.id) as { id: string } | undefined;

        return { responseId: previous.id, state: interaction.state, ...(outbox ? { continuationId: outbox.id } : {}), replayed: true };
      }
      if (interaction.state !== 'pending' || interaction.interaction_version !== response.expectedInteractionVersion) {
        throw new CreativeSessionConflictError('INTERACTION_STATE_CONFLICT');
      }
      const session = this.database.db.prepare('SELECT * FROM creative_sessions WHERE id = ?').get(interaction.session_id) as SessionRow | undefined;

      if (!session || session.state !== 'awaiting_input' || session.pending_interaction_id !== interaction.id ||
        session.brief_version !== response.expectedBriefVersion || interaction.brief_version !== response.expectedBriefVersion) {
        throw new CreativeSessionConflictError('BRIEF_VERSION_CONFLICT');
      }
      const request = parseInteractionRequest(JSON.parse(interaction.request_json));
      let nextState: InteractionRow['state'];
      let sessionState: SessionState;
      let nextBriefVersion = session.brief_version;

      if (response.action === 'submit') {
        validateInteractionAnswers(request, response.answers);
        nextState = 'answered';
        sessionState = 'discovering';
        const merged = this.applyAnswersToBrief(session, request, response.answers, responseId, now);

        if (merged) {
          nextBriefVersion = merged.briefVersion;
          if (merged.executionReady) {
            sessionState = 'executing';
          }
        }
      } else if (response.action === 'cancel') {
        nextState = 'canceled';
        sessionState = 'canceled';
      } else {
        nextState = 'superseded';
        sessionState = 'discovering';
      }

      const inserted = this.database.db.prepare(`INSERT INTO interaction_responses
        (id, interaction_id, client_request_id, request_hash, action, response_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(responseId, interaction.id, response.clientRequestId, requestHash, response.action, canonicalSerialize(response), now);
      const updated = this.database.db.prepare(`UPDATE interactions SET state = ?, updated_at = ?, resolved_at = ?
        WHERE id = ? AND state = 'pending' AND interaction_version = ?`).run(nextState, now, now, interaction.id, response.expectedInteractionVersion);

      if (updated.changes !== 1 || inserted.changes !== 1) {
        throw new CreativeSessionConflictError('INTERACTION_STATE_CONFLICT');
      }
      this.database.db.prepare(`UPDATE creative_sessions SET state = ?, brief_version = ?, pending_interaction_id = NULL, updated_at = ?
        WHERE id = ? AND brief_version = ? AND pending_interaction_id = ?`).run(sessionState, nextBriefVersion, now, session.id, session.brief_version, interaction.id);
      if (response.action === 'cancel') {
        canceledSession = { sessionId: session.id, briefVersion: session.brief_version };
        this.database.db.prepare(`UPDATE interactions SET state = 'canceled', updated_at = ?, resolved_at = ?
          WHERE session_id = ? AND state = 'pending'`).run(now, now, session.id);
        this.database.db.prepare(`DELETE FROM continuation_outbox WHERE session_id = ? AND state = 'pending'`).run(session.id);
      } else {
        this.database.db.prepare(`INSERT INTO continuation_outbox
          (id, response_id, session_id, logical_event_id, payload_json, state, created_at)
          VALUES (?, ?, ?, ?, ?, 'pending', ?)`)
            .run(continuationId, responseId, session.id, `creative-response-${responseId}`, canonicalSerialize({ response }), now);
      }

          return { responseId, state: nextState, ...(response.action === 'cancel' ? {} : { continuationId }), replayed: false };
    });

    const result = transaction();

    if (canceledSession) {
      this.cancelMediaTasks?.(canceledSession.sessionId, canceledSession.briefVersion);
    }

    return result;
  }
}
