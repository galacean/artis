import { PluginSettingsStore, configIdentity, HTTPError } from '@galacean/artis-app-server/plugin';
import { resolvePluginConfig } from '@galacean/artis-app-protocol';
import { isResourceReference } from '@galacean/artis-app-protocol';
import { createHash } from 'node:crypto';
import { uiDesign } from '../manifest.js';
import { MAX_UI_REFERENCE_ASSETS, isUIHTMLQualityReport } from '../protocol.js';
import type { UIHTMLQualityReport, DesignSystemRef, UIDesignRequest } from '../protocol.js';
import {
  UIFileConflictError,
  UIFileFormatError,
  withUIProjectWriteLock,
} from './file-system.js';
import type { UIStorage } from './storage.js';
import { isUIAgentAction } from './action-registry.js';
import type { UIAgentAction, UIAgentActionType } from './action-registry.js';
import type { CreativeExecutionContext } from './execution.js';

export type UIProjectConfig = {
  schemaVersion: 1;
  configVersion: number;
  defaults: {
    output: UIDesignRequest['output'];
    device: UIDesignRequest['device'];
    designSystem?: DesignSystemRef;
  };
}

export type UIActionReceipt = {
  actionId: string;
  inputHash: string;
  committedAt: string;
  result: unknown;
}

export type UIArtifactFile = {
  path: string;
  sha256: string;
  size: number;
}

export type UIHTMLMediaTask = {
  slotId: string;
  alt: string;
  taskId: string;
}

export type UIHTMLPublication = {
  actionId: string;
  inputHash: string;
  title: string;
  css: string;
  knownCopy: string;
}

export type UIArtifactManifest = {
  schemaVersion: 1;
  projectId: string;
  artifactId: string;
  revision: number;
  kind: 'html' | 'image' | 'design-system';
  renderer: 'html' | 'image' | 'design-system';
  title: string;
  contentHash: string;
  publicationId: string;
  entry?: string;
  files: UIArtifactFile[];
  createdAt: string;
  quality?: UIHTMLQualityReport;
} & ({ imported: true; workflowId?: never; actionId?: never } | { imported?: never; workflowId: string; actionId: string })

type UIWorkflowBase = {
  schemaVersion: 1;
  workflowId: string;
  projectId: string;
  originConversationId: string;
  activeRunId?: string;
  activationRequestHash: string;
  activationSource: 'explicit-task' | 'agent-intent';
  request: UIDesignRequest;
  creativeExecution?: CreativeExecutionContext;
  designSystemSnapshot?: DesignSystemRef;
  designSystemSnapshotId?: string;
  skillVersion: string;
  actionReceipts: Record<string, UIActionReceipt>;
  draftCursor: number;
  mediaTaskId?: string;
  htmlMediaTasks?: UIHTMLMediaTask[];
  htmlPublication?: UIHTMLPublication;
  stateVersion: number;
  createdAt: string;
  updatedAt: string;
}

export type UIWorkflowTerminalStatus = 'completed' | 'failed' | 'canceled';
export type UIWorkflowStage = UIAgentActionType | 'waiting_media' | UIWorkflowTerminalStatus;

type UIWorkflowActionPhase = {
  [T in UIAgentActionType]: {
    status: 'running' | 'paused';
    stage: T;
    pendingAction: UIAgentAction<T>;
    mediaTaskId?: never;
  };
}[UIAgentActionType];

export type UIWorkflowPhase = UIWorkflowActionPhase |
  { status: 'running'; stage: 'waiting_media'; pendingAction: null; mediaTaskId: string } |
  { status: 'paused'; stage: 'waiting_media'; pendingAction: null; mediaTaskId: string } |
  { status: 'completed'; stage: 'completed'; pendingAction: null; mediaTaskId?: string } |
  { status: 'failed'; stage: 'failed'; pendingAction: null; mediaTaskId?: string } |
  { status: 'canceled'; stage: 'canceled'; pendingAction: null; mediaTaskId?: string };

export type UIWorkflowState = UIWorkflowBase & UIWorkflowPhase;
export type UIWorkflowRuntimeContext = Pick<UIWorkflowState,
  'workflowId' | 'stateVersion' | 'draftCursor' | 'status' | 'stage' | 'designSystemSnapshotId'
> & {
  pendingAction: Pick<UIAgentAction, 'actionId' | 'type' | 'stateVersion'> | null;
  mediaTaskId?: string;
};

export type UIDraftChunk = {
  workflowId: string;
  actionId: string;
  chunkIndex: number;
  baseCursor: number;
  content: string;
  contentHash: string;
}

type WorkflowBasePatch = Partial<Pick<UIWorkflowBase,
  'activeRunId' | 'creativeExecution' | 'request' | 'designSystemSnapshot' | 'designSystemSnapshotId' | 'htmlMediaTasks' | 'htmlPublication'
>>
type WorkflowPhaseMetadataPatch = { status?: never; stage?: never; pendingAction?: never; mediaTaskId?: never }
type WorkflowPatch = WorkflowBasePatch & (UIWorkflowPhase | WorkflowPhaseMetadataPatch)

const SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;

function isUIWorkflowPhase (value: unknown): value is Record<string, unknown> & UIWorkflowBase & UIWorkflowPhase {
  if (!isRecord(value)) {
    return false;
  }
  if ((value.status === 'running' || value.status === 'paused') && isUIAgentAction(value.pendingAction)) {
    return value.stage === value.pendingAction.type && value.mediaTaskId === undefined;
  }
  if ((value.status === 'running' || value.status === 'paused') && value.stage === 'waiting_media') {
    return value.pendingAction === null && typeof value.mediaTaskId === 'string' && value.mediaTaskId.length > 0;
  }
  if (value.status === 'completed' || value.status === 'failed' || value.status === 'canceled') {
    return value.stage === value.status && value.pendingAction === null &&
      (value.mediaTaskId === undefined || typeof value.mediaTaskId === 'string' && value.mediaTaskId.length > 0);
  }

  return false;
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isUIHTMLMediaTasks (value: unknown): value is UIHTMLMediaTask[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 6 && value.every(item => isRecord(item) &&
    typeof item.slotId === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(item.slotId) &&
    typeof item.alt === 'string' && item.alt.trim().length > 0 && item.alt.length <= 200 &&
    typeof item.taskId === 'string' && item.taskId.length > 0) &&
    new Set(value.map(item => (item as UIHTMLMediaTask).slotId)).size === value.length &&
    new Set(value.map(item => (item as UIHTMLMediaTask).taskId)).size === value.length;
}

function isUIHTMLPublication (value: unknown): value is UIHTMLPublication {
  return isRecord(value) && typeof value.actionId === 'string' && SEGMENT_PATTERN.test(value.actionId) &&
    typeof value.inputHash === 'string' && HASH_PATTERN.test(value.inputHash) &&
    typeof value.title === 'string' && value.title.trim().length > 0 && value.title.length <= 200 &&
    typeof value.css === 'string' && Buffer.byteLength(value.css) <= 256_000 &&
    typeof value.knownCopy === 'string' && value.knownCopy.length <= 64_000;
}

function isDesignSystemRef (value: unknown): value is DesignSystemRef {
  return isRecord(value) &&
    typeof value.id === 'string' && /^(builtin:[a-z0-9][a-z0-9-]{0,127}|project:[A-Za-z0-9][A-Za-z0-9._-]{0,127})$/.test(value.id) &&
    Number.isInteger(value.revision) && Number(value.revision) > 0 &&
    typeof value.contentHash === 'string' && HASH_PATTERN.test(value.contentHash);
}

function isUIProjectConfig (value: unknown): value is UIProjectConfig {
  if (!isRecord(value) || value.schemaVersion !== 1 || !Number.isInteger(value.configVersion) || Number(value.configVersion) < 0 || !isRecord(value.defaults)) {
    return false;
  }
  const defaults = value.defaults;

  return ['html', 'image', 'design-system'].includes(String(defaults.output)) &&
    ['desktop', 'mobile'].includes(String(defaults.device)) &&
    (defaults.designSystem === undefined || isDesignSystemRef(defaults.designSystem));
}

function isReceipt (value: unknown): value is UIActionReceipt {
  return isRecord(value) &&
    typeof value.actionId === 'string' && SEGMENT_PATTERN.test(value.actionId) &&
    typeof value.inputHash === 'string' && HASH_PATTERN.test(value.inputHash) &&
    typeof value.committedAt === 'string' && !Number.isNaN(Date.parse(value.committedAt)) &&
    'result' in value;
}

export function isUIArtifactManifest (value: unknown): value is UIArtifactManifest {
  return isRecord(value) &&
    value.schemaVersion === 1 &&
    (value.quality === undefined || value.kind === 'html' && isUIHTMLQualityReport(value.quality)) &&
    typeof value.projectId === 'string' && SEGMENT_PATTERN.test(value.projectId) &&
    typeof value.artifactId === 'string' && SEGMENT_PATTERN.test(value.artifactId) &&
    Number.isInteger(value.revision) && Number(value.revision) > 0 &&
    ['html', 'image', 'design-system'].includes(String(value.kind)) &&
    ['html', 'image', 'design-system'].includes(String(value.renderer)) &&
    typeof value.title === 'string' && value.title.length > 0 &&
    typeof value.contentHash === 'string' && HASH_PATTERN.test(value.contentHash) &&
    (value.imported === true
      ? value.workflowId === undefined && value.actionId === undefined
      : value.imported === undefined && typeof value.workflowId === 'string' && SEGMENT_PATTERN.test(value.workflowId) &&
        typeof value.actionId === 'string' && SEGMENT_PATTERN.test(value.actionId)) &&
    typeof value.publicationId === 'string' && SEGMENT_PATTERN.test(value.publicationId) &&
    (value.entry === undefined || typeof value.entry === 'string' && value.entry.length > 0) &&
    Array.isArray(value.files) && value.files.every(file => isRecord(file) &&
      typeof file.path === 'string' && file.path.length > 0 && !file.path.startsWith('/') && !file.path.includes('\\') &&
      !file.path.split('/').some(segment => !segment || segment === '.' || segment === '..') &&
      typeof file.sha256 === 'string' && HASH_PATTERN.test(file.sha256) &&
      Number.isInteger(file.size) && Number(file.size) >= 0) &&
    typeof value.createdAt === 'string' && !Number.isNaN(Date.parse(value.createdAt));
}

function isWorkflowState (value: unknown): value is UIWorkflowState {
  return isRecord(value) &&
    value.schemaVersion === 1 &&
    typeof value.workflowId === 'string' && SEGMENT_PATTERN.test(value.workflowId) &&
    typeof value.projectId === 'string' && SEGMENT_PATTERN.test(value.projectId) &&
    typeof value.originConversationId === 'string' && value.originConversationId.length > 0 &&
    (value.activeRunId === undefined || typeof value.activeRunId === 'string') &&
    typeof value.activationRequestHash === 'string' && HASH_PATTERN.test(value.activationRequestHash) &&
    (value.activationSource === 'explicit-task' || value.activationSource === 'agent-intent') &&
    isRecord(value.request) &&
    ['html', 'image', 'design-system'].includes(String(value.request.output)) &&
    ['desktop', 'mobile'].includes(String(value.request.device)) &&
    (value.designSystemSnapshot === undefined || isDesignSystemRef(value.designSystemSnapshot)) &&
    (value.designSystemSnapshotId === undefined || typeof value.designSystemSnapshotId === 'string' && SEGMENT_PATTERN.test(value.designSystemSnapshotId)) &&
    typeof value.skillVersion === 'string' && value.skillVersion.length > 0 &&
    (value.creativeExecution === undefined || isRecord(value.creativeExecution) &&
      typeof value.creativeExecution.sessionId === 'string' && Number.isInteger(value.creativeExecution.briefVersion) &&
      (value.creativeExecution.scenarioId === undefined || value.creativeExecution.scenarioId === 'image' || value.creativeExecution.scenarioId === 'ui-design') &&
      (value.creativeExecution.uiReferenceAssets === undefined || Array.isArray(value.creativeExecution.uiReferenceAssets) &&
        value.creativeExecution.uiReferenceAssets.length <= MAX_UI_REFERENCE_ASSETS && value.creativeExecution.uiReferenceAssets.every(asset =>
          isRecord(asset) && typeof asset.path === 'string' && isResourceReference(asset.path) &&
          typeof asset.assetName === 'string' && asset.assetName.length > 0)) &&
      (value.creativeExecution.uiImagePolicy === undefined || value.creativeExecution.uiImagePolicy === 'generate' || value.creativeExecution.uiImagePolicy === 'placeholder') &&
      (value.creativeExecution.uiDesignSystem === undefined || isDesignSystemRef(value.creativeExecution.uiDesignSystem)) &&
      (value.creativeExecution.confirmedFacts === undefined || Array.isArray(value.creativeExecution.confirmedFacts) &&
        value.creativeExecution.confirmedFacts.every(fact => isRecord(fact) && typeof fact.key === 'string' &&
          fact.needsConfirmation === false && (fact.source === 'user-explicit' || fact.source === 'user-answer')))) &&
    isUIWorkflowPhase(value) &&
    isRecord(value.actionReceipts) && Object.values(value.actionReceipts).every(isReceipt) &&
    Number.isInteger(value.draftCursor) && Number(value.draftCursor) >= -1 &&
    (value.mediaTaskId === undefined || typeof value.mediaTaskId === 'string') &&
    (value.htmlMediaTasks === undefined || isUIHTMLMediaTasks(value.htmlMediaTasks)) &&
    (value.htmlPublication === undefined || isUIHTMLPublication(value.htmlPublication)) &&
    Number.isInteger(value.stateVersion) && Number(value.stateVersion) >= 0 &&
    typeof value.createdAt === 'string' && !Number.isNaN(Date.parse(value.createdAt)) &&
    typeof value.updatedAt === 'string' && !Number.isNaN(Date.parse(value.updatedAt));
}

function assertSegment (value: string, name: string): void {
  if (!SEGMENT_PATTERN.test(value) || value === '.' || value === '..') {
    throw new UIFileFormatError(`${name} must be a safe path segment.`);
  }
}

export class UIProjectFileStore {
  private readonly settings: PluginSettingsStore;
  constructor (readonly storage: UIStorage) {
    this.settings = new PluginSettingsStore(storage.database);
  }

  async getConfig (projectId: string): Promise<UIProjectConfig> {
    const stored = this.settings.read(uiDesign, projectId);
    const values = resolvePluginConfig(uiDesign.config!, stored);
    const config = {
      schemaVersion: 1, configVersion: stored.project!.revision,
      defaults: {
        output: values.output, device: values.device,
        ...(typeof values.designSystem === 'string' && values.designSystem ? { designSystem: JSON.parse(values.designSystem) as unknown } : {}),
      },
    };

    if (!isUIProjectConfig(config)) { throw new UIFileFormatError('Invalid project configuration.'); }

    return config;
  }

  async updateConfig (projectId: string, expectedVersion: number, defaults: UIProjectConfig['defaults']): Promise<UIProjectConfig> {
    try {
      this.settings.update(uiDesign, projectId, {
        identity: configIdentity(uiDesign),
        project: { revision: expectedVersion, values: {
          output: defaults.output, device: defaults.device,
          designSystem: defaults.designSystem ? JSON.stringify(defaults.designSystem) : '',
        } },
      });
    } catch (error) {
      if (error instanceof HTTPError && error.statusCode === 409) { throw new UIFileConflictError('The saved version has changed.'); }
      throw error;
    }

    return this.getConfig(projectId);
  }

  async createWorkflow (state: UIWorkflowState): Promise<UIWorkflowState> {
    assertSegment(state.workflowId, 'workflowId');

    return withUIProjectWriteLock(state.projectId, async () => {
      if (!isWorkflowState(state) || state.stateVersion !== 0 || state.draftCursor !== -1) {
        throw new UIFileFormatError('Initial workflow state has an unsupported format.');
      }
      if (await this.getWorkflow(state.projectId, state.workflowId)) { throw new UIFileConflictError('Workflow already exists.'); }
      this.storage.insert(state.projectId, 'workflow', state.workflowId, 0, state);

      return structuredClone(state);
    });
  }

  async getWorkflow (projectId: string, workflowId: string): Promise<UIWorkflowState | undefined> {
    assertSegment(workflowId, 'workflowId');
    const data = this.storage.read(projectId, 'workflow', workflowId);

    return data === undefined ? undefined : this.validate(projectId, workflowId, data);
  }

  private validate (projectId: string, workflowId: string, value: unknown): UIWorkflowState {
    if (!isWorkflowState(value) || value.projectId !== projectId || value.workflowId !== workflowId) {
      throw new UIFileFormatError('Workflow data or identity is invalid.');
    }

    return value;
  }

  listWorkflows (projectId: string): UIWorkflowState[] {
    return this.storage.rows(projectId, 'workflow').map(row => this.validate(projectId, row.name, JSON.parse(row.data)));
  }

  private writeWorkflowState (state: UIWorkflowState): void {
    this.validate(state.projectId, state.workflowId, state);
    this.storage.update(state.projectId, 'workflow', state.workflowId, state.stateVersion - 1, state);
  }

  async updateWorkflow (projectId: string, workflowId: string, expectedVersion: number, patch: WorkflowPatch): Promise<UIWorkflowState> {
    return withUIProjectWriteLock(projectId, async () => {
      const current = await this.getWorkflow(projectId, workflowId);

      if (!current) {
        throw new UIFileFormatError('Workflow not found.');
      }
      if (current.stateVersion !== expectedVersion) {
        throw new UIFileConflictError(`Expected workflow state version ${expectedVersion}; current version is ${current.stateVersion}.`);
      }
      const candidate: unknown = {
        ...current,
        ...structuredClone(patch),
        stateVersion: current.stateVersion + 1,
        updatedAt: new Date().toISOString(),
      };

      if (!isWorkflowState(candidate)) {
        throw new UIFileFormatError('Workflow update does not form a valid phase transition.');
      }

      const updated = candidate;

      this.writeWorkflowState(updated);

      return structuredClone(updated);
    });
  }

  async commitAction (
    projectId: string,
    workflowId: string,
    input: { expectedVersion: number; actionId: string; inputHash: string; result: unknown; patch?: WorkflowPatch },
    publish?: () => void,
  ): Promise<{ state: UIWorkflowState; replayed: boolean }> {
    assertSegment(input.actionId, 'actionId');
    if (!HASH_PATTERN.test(input.inputHash)) {
      throw new UIFileFormatError('Action inputHash must be a SHA-256 hash.');
    }

    return withUIProjectWriteLock(projectId, async () => {
      const current = await this.getWorkflow(projectId, workflowId);

      if (!current) {
        throw new UIFileFormatError('Workflow not found.');
      }
      const priorReceipt = current.actionReceipts[input.actionId];

      if (priorReceipt) {
        if (priorReceipt.inputHash !== input.inputHash) {
          throw new UIFileConflictError('actionId was already committed with different input.');
        }

        return { state: current, replayed: true };
      }
      if (current.stateVersion !== input.expectedVersion) {
        throw new UIFileConflictError(`Expected workflow state version ${input.expectedVersion}; current version is ${current.stateVersion}.`);
      }
      let serializedResult: string | undefined;

      try {
        serializedResult = JSON.stringify(input.result);
      } catch (error) {
        throw new UIFileFormatError(`Action receipt result is not JSON serializable: ${error instanceof Error ? error.message : String(error)}`);
      }
      if (serializedResult === undefined || Buffer.byteLength(serializedResult) > 64 * 1024) {
        throw new UIFileFormatError('Action receipt result exceeds the 64 KiB limit.');
      }
      const receipt: UIActionReceipt = {
        actionId: input.actionId,
        inputHash: input.inputHash,
        committedAt: new Date().toISOString(),
        result: structuredClone(input.result),
      };
      const candidate: unknown = {
        ...current,
        ...structuredClone(input.patch ?? {}),
        actionReceipts: { ...current.actionReceipts, [input.actionId]: receipt },
        stateVersion: current.stateVersion + 1,
        updatedAt: receipt.committedAt,
      };

      if (!isWorkflowState(candidate)) {
        throw new UIFileFormatError('Action commit does not form a valid workflow phase transition.');
      }

      const updated = candidate;

      this.storage.database.db.transaction(() => {
        publish?.();
        this.writeWorkflowState(updated);
      })();

      return { state: structuredClone(updated), replayed: false };
    });
  }

  async writeDraftChunk (
    projectId: string,
    workflowId: string,
    input: { actionId: string; chunkIndex: number; baseCursor: number; content: string },
    maxBytes = 64 * 1024,
  ): Promise<UIDraftChunk> {
    assertSegment(input.actionId, 'actionId');
    const contentHash = createHash('sha256').update(input.content).digest('hex');

    if (!Number.isInteger(input.chunkIndex) || input.chunkIndex < 0 || !Number.isInteger(input.baseCursor) || Buffer.byteLength(input.content) > maxBytes) {
      throw new UIFileFormatError('Draft chunk index, cursor, or byte length is invalid.');
    }

    return withUIProjectWriteLock(projectId, async () => {
      const current = await this.getWorkflow(projectId, workflowId);

      if (!current) {
        throw new UIFileFormatError('Workflow not found.');
      }
      if (!isRecord(current.pendingAction) || current.pendingAction.actionId !== input.actionId) {
        throw new UIFileConflictError('Draft chunk actionId does not match the workflow pending action.');
      }
      const chunk: UIDraftChunk = { workflowId, actionId: input.actionId, chunkIndex: input.chunkIndex, baseCursor: input.baseCursor, content: input.content, contentHash };

      if (current.draftCursor === input.chunkIndex) {
        const existing = (await this.readDraftChunks(projectId, workflowId))[input.chunkIndex];

        if (existing.actionId !== input.actionId || existing.contentHash !== contentHash || existing.baseCursor !== input.baseCursor) {
          throw new UIFileConflictError('Draft chunk index was already written with different content.');
        }

        return existing;
      }
      if (current.draftCursor !== input.baseCursor || input.chunkIndex !== input.baseCursor + 1) {
        throw new UIFileConflictError('Draft cursor no longer matches the workflow.');
      }
      const hash = await this.storage.objects.put(Buffer.from(input.content));
      const db = this.storage.database.db;

      db.transaction(() => {
        this.writeWorkflowState({ ...current, draftCursor: input.chunkIndex, stateVersion: current.stateVersion + 1, updatedAt: new Date().toISOString() });
        db.prepare('INSERT INTO ui_chunks VALUES (?,?,?,?,?)').run(projectId, workflowId, input.chunkIndex, input.actionId, hash);
      })();

      return chunk;
    });
  }

  async readDraftChunks (projectId: string, workflowId: string, after = -1, through?: number): Promise<UIDraftChunk[]> {
    const workflow = await this.getWorkflow(projectId, workflowId);

    if (!workflow) { throw new UIFileFormatError('Workflow not found.'); }
    const end = through ?? workflow.draftCursor;
    const rows = this.storage.database.db.prepare('SELECT position,action_id,hash FROM ui_chunks WHERE project_id=? AND workflow_id=? AND position>? AND position<=? ORDER BY position')
      .all(projectId, workflowId, after, end) as { position: number; action_id: string; hash: string }[];

    if (rows.length !== end - after || rows.some((row, index) => row.position !== after + index + 1)) {
      throw new UIFileFormatError('Committed draft chunks do not match the workflow cursor.');
    }

    return Promise.all(rows.map(async row => ({
      workflowId, actionId: row.action_id, chunkIndex: row.position, baseCursor: row.position - 1,
      content: (await this.storage.objects.read(row.hash)).toString('utf8'), contentHash: row.hash,
    })));
  }
}
