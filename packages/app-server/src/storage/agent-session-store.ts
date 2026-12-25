import type { TokenUsage } from '@galacean/artis-app-protocol';
import type { AgentDatabase } from './database.js';

export type AgentSessionRecord = {
  conversationId: string;
  runtimeId: string;
  providerIdentity: string;
  nativeSessionId: string;
  model?: string;
  cwd: string;
  lastAssistantMessageId: string;
  stablePromptHash: string;
  promptFormatVersion: number;
  contractHash: string;
  deliveredContext: Record<string, string>;
  nativeUsage?: TokenUsage;
  updatedAt: number;
}

type AgentSessionRow = {
  conversation_id: string;
  runtime_id: string;
  provider_identity: string;
  native_session_id: string;
  model: string | null;
  cwd: string;
  last_assistant_message_id: string;
  stable_prompt_hash: string;
  prompt_format_version: number;
  contract_hash: string;
  hashes_json: string;
  native_usage_json: string | null;
  updated_at: number;
}

function fromRow (row: AgentSessionRow): AgentSessionRecord {
  return {
    conversationId: row.conversation_id,
    runtimeId: row.runtime_id,
    providerIdentity: row.provider_identity,
    nativeSessionId: row.native_session_id,
    ...(row.model ? { model: row.model } : {}),
    cwd: row.cwd,
    lastAssistantMessageId: row.last_assistant_message_id,
    stablePromptHash: row.stable_prompt_hash,
    promptFormatVersion: row.prompt_format_version,
    contractHash: row.contract_hash,
    deliveredContext: JSON.parse(row.hashes_json) as Record<string, string>,
    ...(row.native_usage_json ? { nativeUsage: JSON.parse(row.native_usage_json) as TokenUsage } : {}),
    updatedAt: row.updated_at,
  };
}

/** The custom session storage interface is used to save and restore Agent sessions. */
export type AgentSessionPersistence = {
  get (conversationId: string, runtimeId: string, providerIdentity: string): AgentSessionRecord | undefined;
  set (record: Omit<AgentSessionRecord, 'updatedAt'>): void;
  delete (conversationId: string, runtimeId: string, providerIdentity: string): void;
}

/** This feature stores the memory session of the host for testing purposes, with no record retained upon process termination. */
export class InMemoryAgentSessionStore implements AgentSessionPersistence {
  protected readonly sessions = new Map<string, AgentSessionRecord>();
  private key (conversationId: string, runtimeId: string, providerIdentity: string): string {
    return `${conversationId}:${runtimeId}:${providerIdentity}`;
  }
  get (conversationId: string, runtimeId: string, providerIdentity: string): AgentSessionRecord | undefined {
    return this.sessions.get(this.key(conversationId, runtimeId, providerIdentity));
  }
  set (record: Omit<AgentSessionRecord, 'updatedAt'>): void {
    this.sessions.set(this.key(record.conversationId, record.runtimeId, record.providerIdentity), { ...record, updatedAt: Date.now() });
  }
  delete (conversationId: string, runtimeId: string, providerIdentity: string): void {
    this.sessions.delete(this.key(conversationId, runtimeId, providerIdentity));
  }
}

export class AgentSessionStore implements AgentSessionPersistence {
  constructor (private readonly database: AgentDatabase) { }

  get (conversationId: string, runtimeId: string, providerIdentity: string): AgentSessionRecord | undefined {
    const row = this.database.db.prepare(`SELECT s.*, c.hashes_json FROM agent_sessions s
      JOIN agent_session_contexts c USING (conversation_id, runtime_id, provider_identity)
      WHERE conversation_id = ? AND runtime_id = ? AND provider_identity = ?`)
      .get(conversationId, runtimeId, providerIdentity) as AgentSessionRow | undefined;

    return row && fromRow(row);
  }

  set (record: Omit<AgentSessionRecord, 'updatedAt'>): void {
    const db = this.database.db;

    db.transaction(() => {
      db.prepare(`INSERT INTO agent_sessions
        (conversation_id, runtime_id, provider_identity, native_session_id, model, cwd, last_assistant_message_id, stable_prompt_hash, prompt_format_version, contract_hash, native_usage_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(conversation_id, runtime_id, provider_identity) DO UPDATE SET
          native_session_id = excluded.native_session_id, model = excluded.model, cwd = excluded.cwd,
          last_assistant_message_id = excluded.last_assistant_message_id,
          stable_prompt_hash = excluded.stable_prompt_hash, prompt_format_version = excluded.prompt_format_version,
          contract_hash = excluded.contract_hash, native_usage_json = excluded.native_usage_json, updated_at = excluded.updated_at`)
        .run(record.conversationId, record.runtimeId, record.providerIdentity, record.nativeSessionId, record.model ?? null, record.cwd, record.lastAssistantMessageId, record.stablePromptHash, record.promptFormatVersion, record.contractHash, record.nativeUsage ? JSON.stringify(record.nativeUsage) : null, Date.now());
      db.prepare('INSERT OR REPLACE INTO agent_session_contexts (conversation_id, runtime_id, provider_identity, hashes_json) VALUES (?, ?, ?, ?)')
        .run(record.conversationId, record.runtimeId, record.providerIdentity, JSON.stringify(record.deliveredContext));
    })();
  }

  delete (conversationId: string, runtimeId: string, providerIdentity: string): void {
    this.database.db.prepare('DELETE FROM agent_sessions WHERE conversation_id = ? AND runtime_id = ? AND provider_identity = ?').run(conversationId, runtimeId, providerIdentity);
  }
}
