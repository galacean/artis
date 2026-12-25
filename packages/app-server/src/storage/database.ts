import { chmod, mkdir } from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';
import { resolveAgentDataDirectory } from './data-directory.js';

const SCHEMA_VERSION = 1;

/** Errors are thrown when the database schema is incompatible with the current service. */
export class AppDatabaseSchemaMismatchError extends Error {
  readonly code = 'APP_DATABASE_SCHEMA_MISMATCH';

  constructor (readonly databasePath: string, readonly foundVersion: number, readonly expectedVersion: number) {
    super([
      `Database schema mismatch at ${databasePath}.`,
      `Found schema ${foundVersion}, expected ${expectedVersion}.`,
      'This build does not migrate incompatible schemas.',
      'Back up the data directory and start with a fresh directory using ARTIS_AGENT_DATA_DIR.',
    ].join(' '));
    this.name = 'AppDatabaseSchemaMismatchError';
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  title_source TEXT NOT NULL CHECK(title_source IN ('default', 'prompt', 'user')) CHECK((title_source = 'default' AND title = '') OR (title_source != 'default' AND length(trim(title)) > 0)),
  canvas_version INTEGER NOT NULL DEFAULT 0,
  canvas_content_hash TEXT,
  canvas_saved_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS importing_projects (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  title_source TEXT NOT NULL CHECK(title_source IN ('default', 'prompt', 'user')) CHECK((title_source = 'default' AND title = '') OR (title_source != 'default' AND length(trim(title)) > 0)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS conversations_by_project_recency ON conversations(project_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
  content TEXT NOT NULL DEFAULT '',
  run_id TEXT,
  run_status TEXT,
  last_run_event_id INTEGER,
  runtime_id TEXT,
  provider_profile_id TEXT,
  client_request_id TEXT,
  position INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  started_at INTEGER,
  ended_at INTEGER,
  attachments_json TEXT,
  canvas_element_ids_json TEXT,
  annotations_json TEXT,
  UNIQUE(conversation_id, position)
);
CREATE TABLE IF NOT EXISTS message_annotation_previews (
  message_id TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  png BLOB NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS messages_by_request_role ON messages(conversation_id, client_request_id, role) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS assistant_message_by_run ON messages(run_id) WHERE run_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS agent_sessions (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  runtime_id TEXT NOT NULL,
  provider_identity TEXT NOT NULL,
  native_session_id TEXT NOT NULL,
  model TEXT,
  cwd TEXT NOT NULL,
  last_assistant_message_id TEXT NOT NULL,
  stable_prompt_hash TEXT NOT NULL CHECK(length(stable_prompt_hash) = 64),
  prompt_format_version INTEGER NOT NULL CHECK(prompt_format_version > 0),
  contract_hash TEXT NOT NULL CHECK(length(contract_hash) = 64),
  native_usage_json TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(conversation_id, runtime_id, provider_identity)
);
CREATE TABLE IF NOT EXISTS agent_session_contexts (
  conversation_id TEXT NOT NULL,
  runtime_id TEXT NOT NULL,
  provider_identity TEXT NOT NULL,
  hashes_json TEXT NOT NULL,
  PRIMARY KEY(conversation_id, runtime_id, provider_identity),
  FOREIGN KEY(conversation_id, runtime_id, provider_identity)
    REFERENCES agent_sessions(conversation_id, runtime_id, provider_identity) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS workspace_canvas (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  state BLOB NOT NULL,
  version INTEGER NOT NULL,
  hash TEXT,
  saved_at TEXT
);
CREATE TABLE IF NOT EXISTS workspace_canvas_receipts (
  mutation_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  result_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS media_tasks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  client_request_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('queued', 'running', 'done', 'failed', 'interrupted', 'cancelled')),
  surface TEXT NOT NULL CHECK(surface IN ('image', 'video', 'audio')),
  provider_id TEXT NOT NULL,
  model TEXT NOT NULL,
  creative_session_id TEXT,
  creative_brief_version INTEGER,
  request_json TEXT NOT NULL,
  file_json TEXT,
  error_json TEXT,
  usage_json TEXT,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((creative_session_id IS NULL) = (creative_brief_version IS NULL)),
  FOREIGN KEY (creative_session_id, creative_brief_version) REFERENCES creative_briefs(session_id, brief_version) ON DELETE SET NULL,
  UNIQUE(project_id, client_request_id)
);
CREATE INDEX IF NOT EXISTS media_tasks_by_project ON media_tasks(project_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS media_tasks_by_status ON media_tasks(status, updated_at DESC);
CREATE TABLE IF NOT EXISTS creative_sessions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL,
  scenario_version INTEGER NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('discovering', 'awaiting_input', 'executing', 'delivered', 'failed', 'canceled')),
  brief_version INTEGER NOT NULL CHECK(brief_version >= 1),
  pending_interaction_id TEXT,
  runtime_context_json TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS creative_sessions_by_conversation ON creative_sessions(project_id, conversation_id, updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS creative_sessions_one_active_per_conversation
  ON creative_sessions(project_id, conversation_id)
  WHERE state IN ('discovering', 'awaiting_input', 'executing');
CREATE TABLE IF NOT EXISTS creative_briefs (
  session_id TEXT NOT NULL REFERENCES creative_sessions(id) ON DELETE CASCADE,
  brief_version INTEGER NOT NULL CHECK(brief_version >= 1),
  content_hash TEXT NOT NULL CHECK(length(content_hash) = 64),
  content_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(session_id, brief_version)
);
CREATE TABLE IF NOT EXISTS interactions (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES creative_sessions(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  source_run_id TEXT NOT NULL,
  interaction_version INTEGER NOT NULL CHECK(interaction_version >= 1),
  brief_version INTEGER NOT NULL CHECK(brief_version >= 1),
  kind TEXT NOT NULL CHECK(kind IN ('collect')),
  state TEXT NOT NULL CHECK(state IN ('pending', 'answered', 'superseded', 'canceled')),
  request_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS interactions_one_pending_per_session ON interactions(session_id) WHERE state = 'pending';
CREATE INDEX IF NOT EXISTS interactions_by_conversation ON interactions(project_id, conversation_id, created_at DESC);
CREATE TABLE IF NOT EXISTS interaction_responses (
  id TEXT PRIMARY KEY,
  interaction_id TEXT NOT NULL REFERENCES interactions(id) ON DELETE CASCADE,
  client_request_id TEXT NOT NULL,
  request_hash TEXT NOT NULL CHECK(length(request_hash) = 64),
  action TEXT NOT NULL CHECK(action IN ('submit', 'revise', 'cancel')),
  response_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(interaction_id, client_request_id)
);
CREATE TABLE IF NOT EXISTS continuation_outbox (
  id TEXT PRIMARY KEY,
  response_id TEXT NOT NULL UNIQUE REFERENCES interaction_responses(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES creative_sessions(id) ON DELETE CASCADE,
  logical_event_id TEXT NOT NULL UNIQUE,
  payload_json TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('pending', 'delivered')),
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  delivered_at INTEGER
);
CREATE INDEX IF NOT EXISTS continuation_outbox_pending ON continuation_outbox(state, created_at);
CREATE TABLE IF NOT EXISTS app_plugin_settings (
  plugin_id TEXT NOT NULL, identity TEXT NOT NULL, scope_id TEXT NOT NULL,
  values_json TEXT NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  schema_version INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(plugin_id, identity, scope_id)
);
CREATE INDEX IF NOT EXISTS plugin_settings_scope ON app_plugin_settings(scope_id);
CREATE TRIGGER IF NOT EXISTS delete_project_plugin_settings AFTER DELETE ON projects
BEGIN
  DELETE FROM app_plugin_settings WHERE scope_id=OLD.id;
END;
PRAGMA user_version = ${SCHEMA_VERSION};
`;

function checkSchema (connection: Database.Database, databasePath: string): void {
  const version = Number(connection.pragma('user_version', { simple: true }));

  if (version === 0) { return; }
  if (version !== SCHEMA_VERSION) {
    throw new AppDatabaseSchemaMismatchError(databasePath, version, SCHEMA_VERSION);
  }

  // Pre-release builds reused the same version. CREATE TABLE IF NOT EXISTS
  // cannot add missing columns, so reject an incomplete session table before writing.
  const columns = connection.pragma('table_info(agent_sessions)') as { name: string }[];
  const names = new Set(columns.map(column => column.name));

  for (const name of ['stable_prompt_hash', 'prompt_format_version', 'contract_hash', 'native_usage_json']) {
    if (!names.has(name)) {
      throw new Error(`Invalid app.sqlite schema: missing agent_sessions.${name}. Use a fresh data directory.`);
    }
  }
}

/** The persistent database used by the service instance. It is injected or obtained from the host context through service configuration. */
export class AgentDatabase {
  readonly path: string;
  private connection?: Database.Database;

  constructor (dataDirectory = resolveAgentDataDirectory(), databasePath?: string) {
    this.path = databasePath ?? path.join(dataDirectory, 'app.sqlite');
  }

  async initialize (): Promise<void> {
    if (this.connection) {
      return;
    }
    if (this.path !== ':memory:') {
      await mkdir(path.dirname(this.path), { recursive: true, mode: 0o700 });
      await chmod(path.dirname(this.path), 0o700);
    }
    const connection = new Database(this.path);

    try {
      checkSchema(connection, this.path);
      connection.pragma('journal_mode = WAL');
      connection.pragma('foreign_keys = ON');
      connection.pragma('busy_timeout = 5000');
      connection.exec(SCHEMA);
      const columns = connection.pragma('table_info(messages)') as { name: string }[];

      if (!columns.some(column => column.name === 'annotations_json')) {
        connection.exec('ALTER TABLE messages ADD COLUMN annotations_json TEXT');
      }
      const integrity = connection.pragma('quick_check', { simple: true });

      if (integrity !== 'ok') {
        throw new Error(`app.sqlite integrity check failed: ${String(integrity)}`);
      }
      this.connection = connection;
      if (this.path !== ':memory:') {
        await chmod(this.path, 0o600);
      }
    } catch (error) {
      connection.close();
      throw error;
    }
  }

  get db (): Database.Database {
    if (!this.connection) {
      throw new Error('Agent database is not initialized.');
    }

    return this.connection;
  }

  health (): { ok: true; journalMode: string; schemaVersion: number } {
    const result = this.db.pragma('quick_check', { simple: true });

    if (result !== 'ok') {
      throw new Error(`app.sqlite integrity check failed: ${String(result)}`);
    }

    return {
      ok: true,
      journalMode: String(this.db.pragma('journal_mode', { simple: true })),
      schemaVersion: Number(this.db.pragma('user_version', { simple: true })),
    };
  }

  close (): void {
    this.connection?.close();
    this.connection = undefined;
  }
}
