import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { appendFile, chmod, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PROTOCOL_VERSION, ProtocolValidationError } from '@galacean/artis-agent-sdk/protocol';
import { parseAgentTask, safeParseRunSSEEvent } from '@galacean/artis-app-protocol';
import type {
  AgentId,
  RunRecord,
  RunEventPage,
  RunSSEEvent,
  RunStatus,
  RunTask,
} from '@galacean/artis-app-protocol';
import { resolveAgentDataDirectory } from '../storage/data-directory.js';

const RUN_STATUSES = new Set<RunStatus>(['queued', 'running', 'awaiting_command_result', 'suspended', 'completed', 'failed', 'canceled']);

export type CreateStoredRun = {
  runId: string;
  projectId: string;
  conversationId: string;
  runtimeId: string;
  agentId: AgentId;
  task: RunTask;
  clientRequestId: string;
  requestMessage: string;
  requestHash: string;
  snapshotId: string;
}

export type StoredRun = RunRecord & {
  clientRequestId: string;
  requestHash: string;
  snapshotId: string;
  createdAt: number;
  updatedAt: number;
  events: RunSSEEvent[];
}

export type CreateStoredRunResult = {
  created: boolean;
  run: StoredRun;
}

export type RunEventInput = Omit<RunSSEEvent, 'protocolVersion' | 'eventId' | 'occurredAt' | 'runId'>

export type RunStore = {
  initialize (): Promise<void>;
  create (input: CreateStoredRun): Promise<CreateStoredRunResult>;
  findByClientRequestId (projectId: string, conversationId: string, clientRequestId: string): Promise<StoredRun | undefined>;
  get (runId: string): Promise<StoredRun | undefined>;
  list (): Promise<StoredRun[]>;
  setStatus (runId: string, status: RunStatus, terminalReason?: string): Promise<StoredRun | undefined>;
  appendEvent (runId: string, input: RunEventInput): Promise<RunSSEEvent | undefined>;
  replayEvents (runId: string, afterEventId?: number): Promise<RunSSEEvent[]>;
  readEventPage (runId: string, afterEventId: number, limit: number): Promise<RunEventPage>;
  clear (): Promise<void>;
  deleteByProject (projectId: string): Promise<void>;
  deleteByConversation (projectId: string, conversationId: string): Promise<void>;
}

type PersistedRun = Omit<StoredRun, 'events'>

function requestKey (projectId: string, conversationId: string, clientRequestId: string): string {
  return `${projectId}:${conversationId}:${clientRequestId}`;
}

export class RunRequestConflictError extends Error {
  readonly code = 'RUN_REQUEST_CONFLICT';
  constructor () {
    super('clientRequestId was already used for a different run request.');
    this.name = 'RunRequestConflictError';
  }
}

function isRecord (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString (value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isSafeRunId (runId: string): boolean {
  return runId.length > 0
    && runId.length <= 200
    && runId !== '.'
    && runId !== '..'
    && !runId.includes('/')
    && !runId.includes('\\')
    && !runId.includes('\0');
}

function parsePersistedRunState (input: unknown): PersistedRun | undefined {
  if (!isRecord(input)
    || !isNonEmptyString(input.runId)
    || !isNonEmptyString(input.projectId)
    || !isNonEmptyString(input.conversationId)
    || !isNonEmptyString(input.runtimeId)
    || typeof input.status !== 'string'
    || !RUN_STATUSES.has(input.status as RunStatus)
    || !Number.isSafeInteger(input.latestEventId)
    || (input.latestEventId as number) < 0
    || !isNonEmptyString(input.clientRequestId)
    || !isNonEmptyString(input.requestHash)
    || !isNonEmptyString(input.snapshotId)
    || !Number.isFinite(input.createdAt)
    || !Number.isFinite(input.updatedAt)
    || (input.terminalReason !== undefined && typeof input.terminalReason !== 'string')) {
    return undefined;
  }
  let agentTask: { agentId: AgentId; task: RunTask };

  try {
    agentTask = parseAgentTask({ agentId: input.agentId, task: input.task });
  } catch (error) {
    if (error instanceof ProtocolValidationError) {
      return undefined;
    }
    throw error;
  }

  return {
    runId: input.runId,
    projectId: input.projectId,
    conversationId: input.conversationId,
    runtimeId: input.runtimeId,
    ...agentTask,
    status: input.status as RunStatus,
    latestEventId: input.latestEventId as number,
    clientRequestId: input.clientRequestId,
    requestHash: input.requestHash,
    snapshotId: input.snapshotId,
    createdAt: input.createdAt as number,
    updatedAt: input.updatedAt as number,
    ...(input.terminalReason === undefined ? {} : { terminalReason: input.terminalReason }),
  };
}

function isMissingFileError (error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
}

export class InMemoryRunStore implements RunStore {
  protected readonly runs = new Map<string, StoredRun>();
  protected readonly runsByClientRequest = new Map<string, string>();

  initialize (): Promise<void> {
    return Promise.resolve();
  }

  async create (input: CreateStoredRun): Promise<CreateStoredRunResult> {
    return this.createInMemory(input);
  }

  async findByClientRequestId (projectId: string, conversationId: string, clientRequestId: string): Promise<StoredRun | undefined> {
    const runId = this.runsByClientRequest.get(requestKey(projectId, conversationId, clientRequestId));

    return runId ? this.get(runId) : undefined;
  }

  async get (runId: string): Promise<StoredRun | undefined> {
    return this.runs.get(runId);
  }

  async list (): Promise<StoredRun[]> {
    return [...this.runs.values()];
  }

  async setStatus (runId: string, status: RunStatus, terminalReason?: string): Promise<StoredRun | undefined> {
    return this.setStatusInMemory(runId, status, terminalReason);
  }

  async appendEvent (runId: string, input: RunEventInput): Promise<RunSSEEvent | undefined> {
    return this.appendEventInMemory(runId, input);
  }

  async replayEvents (runId: string, afterEventId = 0): Promise<RunSSEEvent[]> {
    return this.runs.get(runId)?.events.filter(event => event.eventId > afterEventId) ?? [];
  }

  async readEventPage (runId: string, afterEventId: number, limit: number): Promise<RunEventPage> {
    const events = (await this.replayEvents(runId, afterEventId)).slice(0, limit + 1);

    return {
      events: events.slice(0, limit),
      ...(events.length > limit ? { nextAfterEventId: events[limit - 1].eventId } : {}),
    };
  }

  async clear (): Promise<void> {
    this.runs.clear();
    this.runsByClientRequest.clear();
  }
  async deleteByProject (projectId: string): Promise<void> {
    for (const run of [...this.runs.values()]) {
      if (run.projectId !== projectId) {
        continue;
      }
      this.runs.delete(run.runId);
      this.runsByClientRequest.delete(requestKey(run.projectId, run.conversationId, run.clientRequestId));
    }
  }
  async deleteByConversation (projectId: string, conversationId: string): Promise<void> {
    for (const run of [...this.runs.values()]) {
      if (run.projectId !== projectId || run.conversationId !== conversationId) {
        continue;
      }
      this.runs.delete(run.runId);
      this.runsByClientRequest.delete(requestKey(run.projectId, run.conversationId, run.clientRequestId));
    }
  }

  protected createInMemory (input: CreateStoredRun): CreateStoredRunResult {
    const existingRunId = this.runsByClientRequest.get(requestKey(input.projectId, input.conversationId, input.clientRequestId));

    if (existingRunId) {
      const run = this.runs.get(existingRunId)!;

      if (run.requestHash !== input.requestHash) {
        throw new RunRequestConflictError();
      }

      return { created: false, run };
    }
    const now = Date.now();
    const run: StoredRun = {
      runId: input.runId,
      projectId: input.projectId,
      conversationId: input.conversationId,
      runtimeId: input.runtimeId,
      agentId: input.agentId,
      task: input.task,
      status: 'queued',
      latestEventId: 0,
      clientRequestId: input.clientRequestId,
      requestHash: input.requestHash,
      snapshotId: input.snapshotId,
      createdAt: now,
      updatedAt: now,
      events: [],
    };

    this.restoreInMemory(run);

    return { created: true, run };
  }

  protected setStatusInMemory (runId: string, status: RunStatus, terminalReason?: string): StoredRun | undefined {
    const run = this.runs.get(runId);

    if (!run) {
      return undefined;
    }
    run.status = status;
    run.terminalReason = terminalReason;
    run.updatedAt = Date.now();

    return run;
  }

  protected appendEventInMemory (runId: string, input: RunEventInput): RunSSEEvent | undefined {
    const run = this.runs.get(runId);

    if (!run) {
      return undefined;
    }
    const event = {
      protocolVersion: PROTOCOL_VERSION,
      eventId: run.latestEventId + 1,
      occurredAt: new Date().toISOString(),
      runId,
      ...input,
    } as RunSSEEvent;

    run.latestEventId = event.eventId;
    run.updatedAt = Date.now();
    run.events.push(event);

    return event;
  }

  protected restoreInMemory (run: StoredRun): void {
    this.runs.set(run.runId, run);
    this.runsByClientRequest.set(requestKey(run.projectId, run.conversationId, run.clientRequestId), run.runId);
  }
}

export class RunDirectoryStore extends InMemoryRunStore {
  private readonly dataDirectory: string;
  private readonly runsDirectory: string;
  private readonly loadedEventRunIds = new Set<string>();
  private readonly eventCacheBytes = new Map<string, number>();
  private readonly maxCachedRuns: number;
  private readonly maxCachedBytes: number;
  private initialized = false;
  private readonly mutationTails = new Map<string | symbol, Promise<void>>();
  private readonly activeRuns = new Set<string>();
  private readonly creationQueue = Symbol('run-creation');
  private mutationBarrier: Promise<void> = Promise.resolve();

  constructor (dataDirectory = resolveAgentDataDirectory(), cache: { maxCachedRuns?: number; maxCachedBytes?: number } = {}) {
    super();
    this.dataDirectory = dataDirectory;
    this.runsDirectory = path.join(dataDirectory, 'runs');
    this.maxCachedRuns = cache.maxCachedRuns ?? 32;
    this.maxCachedBytes = cache.maxCachedBytes ?? 16 * 1024 * 1024;
    if (![this.maxCachedRuns, this.maxCachedBytes].every(value => Number.isSafeInteger(value) && value > 0)) {
      throw new RangeError('Run event cache limits must be positive integers.');
    }
  }

  override async initialize (): Promise<void> {
    if (this.initialized) {
      return;
    }
    await this.ensurePrivateDirectory(this.dataDirectory);
    await this.ensurePrivateDirectory(this.runsDirectory);
    const entries = await readdir(this.runsDirectory, { withFileTypes: true });

    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      if (!entry.isDirectory() || !isSafeRunId(entry.name)) {
        continue;
      }
      const runDirectory = this.resolveRunDirectory(entry.name);
      const statePath = path.join(runDirectory, 'state.json');

      try {
        await chmod(runDirectory, 0o700);
        const state = parsePersistedRunState(JSON.parse(await readFile(statePath, 'utf8')));

        if (state?.runId !== entry.name) {
          continue;
        }
        await chmod(statePath, 0o600);
        try {
          await chmod(path.join(runDirectory, 'events.jsonl'), 0o600);
        } catch (error) {
          if (!isMissingFileError(error)) {
            throw error;
          }
        }
        this.restoreInMemory({ ...state, events: [] });
      } catch (error) {
        if (!isMissingFileError(error) && !(error instanceof SyntaxError)) {
          throw error;
        }
      }
    }
    this.initialized = true;
  }

  override async get (runId: string): Promise<StoredRun | undefined> {
    return this.serialize(runId, async () => {
      const run = this.runs.get(runId);

      if (run) {
        await this.ensureEventsLoaded(run);
      }

      return run;
    });
  }

  override async create (input: CreateStoredRun): Promise<CreateStoredRunResult> {
    return this.serialize(this.creationQueue, async () => {
      if (!isSafeRunId(input.runId)) {
        throw new Error('Run ID must be a safe path segment.');
      }
      const existingRunId = this.runsByClientRequest.get(requestKey(input.projectId, input.conversationId, input.clientRequestId));

      if (existingRunId) {
        const run = this.runs.get(existingRunId)!;

        await this.ensureEventsLoaded(run);
        if (run.requestHash !== input.requestHash) {
          throw new RunRequestConflictError();
        }

        return { created: false, run };
      }
      const runDirectory = this.resolveRunDirectory(input.runId);
      let directoryCreated = false;
      const created = this.createInMemory(input);

      try {
        await mkdir(runDirectory, { mode: 0o700 });
        directoryCreated = true;
        await chmod(runDirectory, 0o700);
        await this.writeState(created.run);
        this.loadedEventRunIds.add(created.run.runId);
        this.eventCacheBytes.set(created.run.runId, 0);

        return created;
      } catch (error) {
        this.runs.delete(created.run.runId);
        this.runsByClientRequest.delete(requestKey(created.run.projectId, created.run.conversationId, created.run.clientRequestId));
        if (directoryCreated) {
          await rm(runDirectory, { recursive: true, force: true });
        }
        throw error;
      }
    });
  }

  override async setStatus (runId: string, status: RunStatus, terminalReason?: string): Promise<StoredRun | undefined> {
    return this.serialize(runId, async () => {
      const run = this.runs.get(runId);

      if (!run) {
        return undefined;
      }
      await this.ensureEventsLoaded(run);
      const updatedRun = { ...run, status, terminalReason, updatedAt: Date.now() };

      await this.writeState(updatedRun);
      Object.assign(run, updatedRun);

      return run;
    });
  }

  override async appendEvent (runId: string, input: RunEventInput): Promise<RunSSEEvent | undefined> {
    return this.serialize(runId, async () => {
      const run = this.runs.get(runId);

      if (!run) {
        return undefined;
      }
      await this.ensureEventsLoaded(run);
      const event = {
        protocolVersion: PROTOCOL_VERSION,
        eventId: run.latestEventId + 1,
        occurredAt: new Date().toISOString(),
        runId,
        ...input,
      } as RunSSEEvent;

      const line = `${JSON.stringify(event)}\n`;

      await appendFile(this.resolveEventsPath(runId), line, { encoding: 'utf8', mode: 0o600 });
      run.latestEventId = event.eventId;
      run.updatedAt = Date.now();
      run.events.push(event);
      this.eventCacheBytes.set(runId, (this.eventCacheBytes.get(runId) ?? 0) + Buffer.byteLength(line));
      if (event.type === 'start' || event.type === 'error' || event.type === 'end') {
        await this.writeState(run).catch(() => undefined);
      }

      return event;
    });
  }

  override async replayEvents (runId: string, afterEventId = 0): Promise<RunSSEEvent[]> {
    return this.serialize(runId, async () => {
      const run = this.runs.get(runId);

      if (!run) {
        return [];
      }
      await this.ensureEventsLoaded(run);

      return run.events.filter(event => event.eventId > afterEventId);
    });
  }

  override async readEventPage (runId: string, afterEventId: number, limit: number): Promise<RunEventPage> {
    if (!this.runs.has(runId)) {
      return { events: [] };
    }
    const input = createReadStream(this.resolveEventsPath(runId), { encoding: 'utf8' });
    const lines = createInterface({ input, crlfDelay: Infinity });
    const events: RunSSEEvent[] = [];
    let latestEventId = 0;

    try {
      for await (const line of lines) {
        let parsed: ReturnType<typeof safeParseRunSSEEvent>;

        try {
          parsed = safeParseRunSSEEvent(JSON.parse(line));
        } catch {
          continue;
        }
        if (!parsed.success || parsed.output.runId !== runId || parsed.output.eventId <= latestEventId) {
          continue;
        }
        latestEventId = parsed.output.eventId;
        if (latestEventId > afterEventId) {
          events.push(parsed.output);
          if (events.length > limit) {
            break;
          }
        }
      }
    } catch (error) {
      if (!isMissingFileError(error)) {
        throw error;
      }
    } finally {
      lines.close();
      input.destroy();
    }

    return {
      events: events.slice(0, limit),
      ...(events.length > limit ? { nextAfterEventId: events[limit - 1].eventId } : {}),
    };
  }

  override async clear (): Promise<void> {
    return this.serializeAll(async () => {
      await super.clear();
      this.loadedEventRunIds.clear();
      this.eventCacheBytes.clear();
      await rm(this.runsDirectory, { recursive: true, force: true });
      await this.ensurePrivateDirectory(this.runsDirectory);
    });
  }
  override async deleteByProject (projectId: string): Promise<void> {
    return this.serializeAll(async () => {
      const runIds = [...this.runs.values()]
        .filter(run => run.projectId === projectId)
        .map(run => run.runId);

      await super.deleteByProject(projectId);
      for (const runId of runIds) {
        this.loadedEventRunIds.delete(runId);
        this.eventCacheBytes.delete(runId);
        await rm(this.resolveRunDirectory(runId), { recursive: true, force: true });
      }
    });
  }
  override async deleteByConversation (projectId: string, conversationId: string): Promise<void> {
    return this.serializeAll(async () => {
      const runIds = [...this.runs.values()]
        .filter(run => run.projectId === projectId && run.conversationId === conversationId)
        .map(run => run.runId);

      await super.deleteByConversation(projectId, conversationId);
      for (const runId of runIds) {
        this.loadedEventRunIds.delete(runId);
        this.eventCacheBytes.delete(runId);
        await rm(this.resolveRunDirectory(runId), { recursive: true, force: true });
      }
    });
  }

  private async ensureEventsLoaded (run: StoredRun): Promise<void> {
    if (this.loadedEventRunIds.has(run.runId)) {
      this.loadedEventRunIds.delete(run.runId);
      this.loadedEventRunIds.add(run.runId);

      return;
    }
    let content: string;

    try {
      content = await readFile(this.resolveEventsPath(run.runId), 'utf8');
    } catch (error) {
      if (!isMissingFileError(error)) {
        throw error;
      }
      content = '';
    }
    const events: RunSSEEvent[] = [];
    let latestEventId = 0;

    for (const line of content.split('\n')) {
      if (!line.trim()) {
        continue;
      }
      try {
        const parsed = safeParseRunSSEEvent(JSON.parse(line));

        if (!parsed.success
          || parsed.output.runId !== run.runId
          || parsed.output.eventId <= latestEventId) {
          continue;
        }
        events.push(parsed.output);
        latestEventId = parsed.output.eventId;
      } catch {
        // Ignore malformed or partially written records without losing valid events.
      }
    }
    run.events = events;
    run.latestEventId = Math.max(run.latestEventId, latestEventId);
    this.loadedEventRunIds.add(run.runId);
    this.eventCacheBytes.set(run.runId, Buffer.byteLength(content));
  }

  private evictEventCache (): void {
    let bytes = [...this.eventCacheBytes.values()].reduce((total, size) => total + size, 0);

    while (this.loadedEventRunIds.size > this.maxCachedRuns || bytes > this.maxCachedBytes) {
      const oldest = [...this.loadedEventRunIds].find(runId => !this.activeRuns.has(runId));

      if (oldest === undefined) {
        break;
      }
      const run = this.runs.get(oldest);

      if (run) {
        run.events = [];
      }
      bytes -= this.eventCacheBytes.get(oldest) ?? 0;
      this.loadedEventRunIds.delete(oldest);
      this.eventCacheBytes.delete(oldest);
    }
  }

  private async ensurePrivateDirectory (directory: string): Promise<void> {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await chmod(directory, 0o700);
  }

  private resolveRunDirectory (runId: string): string {
    if (!isSafeRunId(runId)) {
      throw new Error('Run ID must be a safe path segment.');
    }

    return path.join(this.runsDirectory, runId);
  }

  private resolveEventsPath (runId: string): string {
    return path.join(this.resolveRunDirectory(runId), 'events.jsonl');
  }

  private async writeState (run: StoredRun): Promise<void> {
    const runDirectory = this.resolveRunDirectory(run.runId);
    const statePath = path.join(runDirectory, 'state.json');
    const temporaryPath = path.join(runDirectory, `.state.${process.pid}.${randomUUID()}.tmp`);
    const state = this.toPersistedRun(run);

    try {
      await writeFile(temporaryPath, `${JSON.stringify(state)}\n`, { encoding: 'utf8', mode: 0o600 });
      await rename(temporaryPath, statePath);
    } catch (error) {
      await rm(temporaryPath, { force: true });
      throw error;
    }
  }

  private serialize<T> (key: string | symbol, operation: () => Promise<T>): Promise<T> {
    const invoke = async (): Promise<T> => {
      if (typeof key === 'string') {
        this.activeRuns.add(key);
      }
      try {
        return await operation();
      } finally {
        if (typeof key === 'string') {
          this.activeRuns.delete(key);
        }
        this.evictEventCache();
      }
    };
    const previous = this.mutationTails.get(key) ?? Promise.resolve();
    const result = Promise.all([previous, this.mutationBarrier]).then(invoke);
    const tail = result.then(() => undefined, () => undefined);

    this.mutationTails.set(key, tail);

    return result.finally(() => {
      if (this.mutationTails.get(key) === tail) {
        this.mutationTails.delete(key);
      }
    });
  }

  private serializeAll<T> (operation: () => Promise<T>): Promise<T> {
    const result = Promise.all([this.mutationBarrier, ...this.mutationTails.values()]).then(operation);

    this.mutationBarrier = result.then(() => undefined, () => undefined);

    return result;
  }

  private toPersistedRun (run: StoredRun): PersistedRun {
    const { events: _events, ...persisted } = run;

    return persisted;
  }
}
