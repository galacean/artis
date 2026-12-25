import { parseCreativeBrief } from '@galacean/artis-app-protocol';
import {
  hashCreativeBrief as hash,
  isSqliteUniqueConstraintError,
  toCreativeExecutionContext,
  CreativeSessionConflictError,
} from '@galacean/artis-app-server/plugin';
import type {
  AgentDatabase,
  CreativeExecutionContext,
  CreativeSessionService,
} from '@galacean/artis-app-server/plugin';
import { designScenario } from './scenario.js';
import { MAX_UI_REFERENCE_ASSETS } from '../protocol.js';
import type { UIDesignRequest } from '../protocol.js';

export class DesignConsultation {
  constructor(private readonly database: AgentDatabase, private readonly sessions: CreativeSessionService) {}

  createDirectUISession (input: {
    projectId: string;
    conversationId: string;
    clientRequestId: string;
    message: string;
    request: UIDesignRequest;
    agentInitiated?: boolean;
  }): { sessionId: string; briefVersion: number; briefHash: string; scenarioId: 'ui-design'; uiReferenceAssets?: { path: string; assetName: string }[] } {
    const source = input.agentInitiated === true ? 'agent-inferred' as const : 'user-explicit' as const;
    const needsConfirmation = input.agentInitiated === true;
    const facts: import('@galacean/artis-app-protocol').CreativeBrief['facts'] = [
      { key: 'goal', value: input.message, source, needsConfirmation },
      { key: 'ui.output', value: input.request.output, source, needsConfirmation },
      { key: 'ui.device', value: input.request.device, source, needsConfirmation },
      { key: 'quantity', value: 1, source: 'user-explicit', needsConfirmation: false },
      ...(input.request.viewport ? [{ key: 'ui.viewport' as const, value: input.request.viewport, source, needsConfirmation }] : []),
      ...(input.request.designSystem ? [{ key: 'ui.designSystem' as const, value: input.request.designSystem, source, needsConfirmation }] : []),
    ];
    const brief = parseCreativeBrief({ schemaVersion: 1, scenarioId: 'ui-design', scenarioVersion: 1, facts });
    const briefHash = hash(brief);
    const sessionId = `session-direct-${hash({ projectId: input.projectId, conversationId: input.conversationId, clientRequestId: input.clientRequestId })}`;
    const existing = this.database.db.prepare(`SELECT s.project_id, s.conversation_id, b.content_hash
      FROM creative_sessions s JOIN creative_briefs b ON b.session_id = s.id AND b.brief_version = 1 WHERE s.id = ?`).get(sessionId) as {
        project_id: string;
        conversation_id: string;
        content_hash: string;
      } | undefined;

    if (existing) {
      if (existing.project_id !== input.projectId || existing.conversation_id !== input.conversationId || existing.content_hash !== briefHash) {
        throw new CreativeSessionConflictError('REQUEST_ID_CONFLICT');
      }

      const uiReferenceAssets = input.request.output === 'html'
        ? this.sessions.findRecentDeliveredImageAssets(input.projectId, input.conversationId, MAX_UI_REFERENCE_ASSETS)
        : [];

      return { sessionId, briefVersion: 1, briefHash, scenarioId: 'ui-design', ...(uiReferenceAssets.length ? { uiReferenceAssets } : {}) };
    }
    this.sessions.cancelActiveSessionForDirectRequest(input.projectId, input.conversationId, 'ui-design');
    this.sessions.assertNoActiveSession(input.projectId, input.conversationId);
    let session: ReturnType<CreativeSessionService['createSession']>;

    try {
      session = this.sessions.createSession({
        sessionId,
        projectId: input.projectId,
        conversationId: input.conversationId,
        scenarioId: 'ui-design',
        scenarioVersion: 1,
        initialBrief: brief,
      });
    } catch (error) {
      if (!isSqliteUniqueConstraintError(error)) {
        throw error;
      }
      const racedRequest = this.database.db.prepare(`SELECT s.project_id, s.conversation_id, b.content_hash
        FROM creative_sessions s JOIN creative_briefs b ON b.session_id = s.id AND b.brief_version = 1
        WHERE s.id = ?`).get(sessionId) as { project_id: string; conversation_id: string; content_hash: string } | undefined;

      if (racedRequest) {
        if (racedRequest.project_id !== input.projectId || racedRequest.conversation_id !== input.conversationId || racedRequest.content_hash !== briefHash) {
          throw new CreativeSessionConflictError('REQUEST_ID_CONFLICT');
        }
        const uiReferenceAssets = input.request.output === 'html'
          ? this.sessions.findRecentDeliveredImageAssets(input.projectId, input.conversationId, MAX_UI_REFERENCE_ASSETS)
          : [];

        return { sessionId, briefVersion: 1, briefHash, scenarioId: 'ui-design', ...(uiReferenceAssets.length ? { uiReferenceAssets } : {}) };
      }
      this.sessions.assertNoActiveSession(input.projectId, input.conversationId);
      throw error;
    }
    const now = Date.now();

    this.database.db.prepare(`UPDATE creative_sessions SET state = 'executing', updated_at = ? WHERE id = ? AND state = 'discovering'`).run(now, session.sessionId);

    const uiReferenceAssets = input.request.output === 'html'
      ? this.sessions.findRecentDeliveredImageAssets(input.projectId, input.conversationId, MAX_UI_REFERENCE_ASSETS)
      : [];

    return {
      sessionId: session.sessionId,
      briefVersion: session.briefVersion,
      briefHash: session.contentHash,
      scenarioId: 'ui-design',
      ...(uiReferenceAssets.length ? { uiReferenceAssets } : {}),
    };
  }

  /** Bind a UI session for agent-initiated HTML workflows to enable ui.* consultation and answer resumption; reuse an existing session rather than creating another. */
  ensureUIExecutionContext (input: {
    projectId: string;
    conversationId: string;
    sessionId?: string;
    create?: { clientRequestId: string; message: string; request: UIDesignRequest };
  }): CreativeExecutionContext | undefined {
    const reusable = (input.sessionId !== undefined
      ? this.database.db.prepare(`SELECT id FROM creative_sessions
        WHERE id = ? AND project_id = ? AND conversation_id = ? AND scenario_id = 'ui-design'`)
        .get(input.sessionId, input.projectId, input.conversationId)
      : this.database.db.prepare(`SELECT id FROM creative_sessions
        WHERE project_id = ? AND conversation_id = ? AND scenario_id = 'ui-design' AND state IN ('discovering', 'executing')
        ORDER BY updated_at DESC LIMIT 1`).get(input.projectId, input.conversationId)) as { id: string } | undefined;

    if (reusable === undefined && input.create === undefined) {
      return undefined;
    }
    const created = reusable === undefined && input.create !== undefined ? this.createDirectUISession({
      projectId: input.projectId,
      conversationId: input.conversationId,
      ...input.create,
      agentInitiated: true,
    }) : undefined;
    const sessionId = reusable?.id ?? created?.sessionId;

    if (sessionId === undefined) {
      return undefined;
    }

    if (reusable) {
      this.database.db.prepare(`UPDATE creative_sessions SET state = 'executing', updated_at = ?
        WHERE id = ? AND state IN ('discovering', 'failed', 'canceled', 'delivered')`).run(Date.now(), sessionId);
    }
    const row = this.database.db.prepare(`SELECT s.brief_version, b.content_json FROM creative_sessions s
      JOIN creative_briefs b ON b.session_id = s.id AND b.brief_version = s.brief_version
      WHERE s.id = ?`).get(sessionId) as { brief_version: number; content_json: string };

    const context = toCreativeExecutionContext(sessionId, row.brief_version, row.content_json, new Map([['ui-design', designScenario]]));
    const brief = parseCreativeBrief(JSON.parse(row.content_json));
    const output = brief.facts.find(fact => fact.key === 'ui.output');
    const uiReferenceAssets = created !== undefined
      ? created.uiReferenceAssets ?? []
      : output?.key === 'ui.output' && output.value === 'html'
        ? this.sessions.findRecentDeliveredImageAssets(input.projectId, input.conversationId, MAX_UI_REFERENCE_ASSETS)
        : [];

    return { ...context, ...(uiReferenceAssets.length ? { uiReferenceAssets } : {}) };
  }
}
