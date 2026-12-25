import { parseJSON } from './json.js';
import type { FileChange, Generation, RuntimeState, WorkspaceEvent, WorkspaceResolution, WorkspaceConflictReview, WorkState, Synchronization, WorkspaceInstructionFormat } from './protocol.js';
import { referenceHash, WorkspaceError } from './protocol.js';
/** Access the service address and token for the workspace. */
export type WorkspaceConnection = {
  baseUrl: string;
  token: string;
  resourceToken?: string;
  /** Gateway authentication headers managed by the project host; do not write them to canvas documents. */
  headers?: Record<string, string>;
  pollIntervalMs?: number;
};
function failure(value: unknown, status: number): WorkspaceError {
  const data = value && typeof value === 'object' ? value as Record<string, unknown> : {};

  return new WorkspaceError(typeof data.code === 'string' ? data.code : 'PROTOCOL_ERROR', typeof data.message === 'string' ? data.message : `工作区请求失败 (${status})`, status);
}
/** Access the local or sandboxed workspace during runtime, supporting file reading, writing, checking, synchronization, and conflict handling. */
export class WorkspaceClient {
  constructor(readonly connection: WorkspaceConnection, private readonly requestFetch: (input: string, init?: RequestInit) => Promise<Response> = globalThis.fetch) { }
  private async request<T>(route: string, value?: unknown, signal?: AbortSignal): Promise<T> {
    const response = await this.requestFetch(`${this.connection.baseUrl.replace(/\/$/, '')}${route}`, { method: value === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${this.connection.token}`, ...this.connection.headers, 'X-Artis-Workspace-Token': this.connection.token, 'Content-Type': 'application/json' }, ...(value === undefined ? {} : { body: JSON.stringify(value) }), signal });
    const result: unknown = await response.json();

    if (!response.ok) {
      throw failure(result, response.status);
    }

    return result as T;
  }
  /** Get a snapshot of the current runtime without triggering a recheck. */
  state(signal?: AbortSignal): Promise<RuntimeState> { return this.request('/__artis/state', undefined, signal); }
  /** List the source file paths in a specified directory. */
  sourceFiles(directory: string, signal?: AbortSignal): Promise<string[]> {
    return this.request('/__artis/source-files?directory=' + encodeURIComponent(directory), undefined, signal);
  }
  /** Read file information from a specified path within the current workspace. */
  file(path: string): Promise<{
    path: string;
    content: string;
    hash: string;
  }> { return this.request(`/__artis/file?path=${encodeURIComponent(path)}`); }
  /** Request runtime checks and return the status after the checks. */
  check(signal?: AbortSignal): Promise<RuntimeState> { return this.request('/__artis/check', {}, signal); }
  /** Check the status of the corresponding work for the specified candidate version. */
  verify(generationId: string): Promise<WorkState> { return this.request('/__artis/verify', { generationId }); }
  /** Acquire a candidate-version lease during multi-file transfers and renew periodically on a best-effort basis. Ignore renewal/release failures; protection ends when the lease expires. Call and await the returned release function after transfer. */
  async retainGeneration(generationId: string): Promise<() => Promise<void>> {
    const { leaseId } = await this.request<{ leaseId: string }>('/__artis/leases', { action: 'acquire', generationId });
    const timer = setInterval(() => { void this.request('/__artis/leases', { action: 'renew', leaseId }).catch(() => undefined); }, 60_000);
    let released = false;

    return async () => {
      if (released) { return; }
      released = true;
      clearInterval(timer);
      await this.request('/__artis/leases', { action: 'release', leaseId }).catch(() => undefined);
    };
  }
  /** Report the save status or conflict of the candidate version to the workspace. */
  reportSynchronization(value: Synchronization & { workId: string }): Promise<unknown> { return this.request('/__artis/synchronization', value); }
  /** Provide the context of the current task to the workspace. */
  updateContext(context: unknown): Promise<unknown> { return this.request('/__artis/context', context); }
  /** Read input materials or information from existing works. */
  authoringContext(view?: 'inputs' | 'works'): Promise<unknown> {
    return this.request('/__artis/context' + (view ? '?view=' + view : ''));
  }
  /** Prepare the instruction file and plugin directory for the executor. */
  prepareAgent(instructionFormat: WorkspaceInstructionFormat, plugins: import('./plugins.js').WorkspacePlugin[] = [], retained: Record<string, string> = {}): Promise<{ instructionsHash: string }> {
    return this.request('/__artis/prepare-agent', { instructionFormat, plugins, retained });
  }
  /** Read the file fingerprint for version checking during subsequent writes. */
  fingerprint(path: string): Promise<{
    path: string;
    hash: string | null;
    size: number;
  }> { return this.request(`/__artis/fingerprint?path=${encodeURIComponent(path)}`); }
  /** List version history of processed files. */
  resolutions(): Promise<WorkspaceResolution[]> { return this.request('/__artis/resolutions'); }
  /** List the file paths that have unresolved conflicts. */
  conflicts(): Promise<{ path: string }[]> { return this.request('/__artis/conflicts'); }
  /** Read from both the draft and the upstream version, and return the review ID for the current merge. */
  reviewConflict(path: string): Promise<WorkspaceConflictReview> { return this.request('/__artis/conflicts', { path }); }
  /** Submit the merge result to match the review version, passing null to delete the file. */
  mergeConflict(reviewId: string, content: string | null): Promise<{ path: string; status: 'merged' }> { return this.request('/__artis/merge', { reviewId, content }); }
  /** Mark the current file as processed and return the version information. */
  resolveFile(path: string): Promise<WorkspaceResolution> { return this.request('/__artis/resolve', { path }); }
  /** Write the upstream file with a specified upstream version. */
  async putUpstream(revision: number, path: string, bytes: Uint8Array): Promise<void> {
    const response = await this.requestFetch(`${this.connection.baseUrl.replace(/\/$/, '')}/__artis/upstream/${revision}/${path.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'PUT', headers: { Authorization: `Bearer ${this.connection.token}`, ...this.connection.headers, 'X-Artis-Workspace-Token': this.connection.token, 'X-Expected-Hash': 'missing' }, body: bytes as unknown as BodyInit,
    });

    if (!response.ok) {
      throw failure(await response.json() as unknown, response.status);
    }
  }
  /** Submit a set of file write or delete operations with an expected hash. */
  applyFiles(changes: FileChange[]): Promise<unknown> { return this.request('/__artis/files', changes); }
  /** Write bytes or data stream. expectedHash is null when a new file is created. */
  async putFile(path: string, expectedHash: string | null, bytes: Uint8Array | ReadableStream<Uint8Array>, digest?: string, signal?: AbortSignal): Promise<void> {
    const init: RequestInit & { duplex?: 'half' } = {
      method: 'PUT', headers: {
        Authorization: `Bearer ${this.connection.token}`, ...this.connection.headers,
        'X-Artis-Workspace-Token': this.connection.token, 'Content-Type': 'application/octet-stream',
        'X-Expected-Hash': expectedHash ?? 'missing', ...(digest ? { 'X-Content-SHA256': digest } : {}),
      },
      body: bytes as BodyInit, ...(bytes instanceof Uint8Array ? {} : { duplex: 'half' }),
      signal,
    };
    const response = await this.requestFetch(`${this.connection.baseUrl.replace(/\/$/, '')}/__artis/upload/${path.split('/').map(encodeURIComponent).join('/')}`, init);

    if (!response.ok) {
      throw failure(await response.json() as unknown, response.status);
    }
  }
  /** Get the element, resource, and source file list by candidate version ID. */
  generation(id: string): Promise<Generation> { return this.request(`/__artis/g/${encodeURIComponent(id)}/canvas.json`); }
  /** Construct a read address for the specified file in the candidate version. */
  fileUrl(generation: Generation, path: string): string {
    const file = [...generation.resources, ...generation.sources].find(file => file.path === path);

    if (!file) {
      throw new WorkspaceError('RESOURCE_MISSING', '文件未包含在 generation 中。');
    }

    return `${this.connection.baseUrl.replace(/\/$/, '')}/__artis/files/${path.split('/').map(encodeURIComponent).join('/')}?hash=${file.hash}${this.connection.resourceToken ? `&access=${encodeURIComponent(this.connection.resourceToken)}` : ''}`;
  }
  /** Resolve the resource reference to an accessible file address within the version. */
  resolve(generation: Generation, reference: string): string {
    const selected = referenceHash(reference);
    const resource = generation.resources.find(file => file.hash === selected);

    return resource ? this.fileUrl(generation, resource.path) : reference;
  }
  /** Read the entire contents of the candidate version into memory. */
  async readFile(generation: Generation, path: string): Promise<Uint8Array> {
    const response = await this.requestFetch(this.fileUrl(generation, path), { headers: { Authorization: `Bearer ${this.connection.token}`, ...this.connection.headers, 'X-Artis-Workspace-Token': this.connection.token } });

    if (!response.ok) {
      throw new WorkspaceError('RESOURCE_READ_FAILED', `读取文件失败：${path}`);
    }

    return new Uint8Array(await response.arrayBuffer());
  }
  /** Read candidate versions from a file stream in bytes, suitable for large files. */
  async streamFile(generation: Generation, path: string): Promise<ReadableStream<Uint8Array>> {
    const response = await this.requestFetch(this.fileUrl(generation, path), { headers: { Authorization: `Bearer ${this.connection.token}`, ...this.connection.headers, 'X-Artis-Workspace-Token': this.connection.token } });

    if (!response.ok || !response.body) {
      throw new WorkspaceError('RESOURCE_READ_FAILED', `读取文件失败：${path}`);
    }

    return response.body;
  }
  async*subscribe(signal?: AbortSignal): AsyncIterable<WorkspaceEvent> {
    if (this.connection.pollIntervalMs) {
      let seq = 0;
      let previous = '';

      while (!signal?.aborted) {
        const state = await this.state(signal);
        const fingerprint = JSON.stringify(state);

        if (fingerprint !== previous) { previous = fingerprint; yield { instanceId: state.instanceId, seq: ++seq, type: 'state', state }; }
        if (signal?.aborted) { return; }
        await new Promise<void>(resolve => {
          const done = (): void => { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve(); };
          const timer = setTimeout(done, Math.max(250, this.connection.pollIntervalMs!));

          signal?.addEventListener('abort', done, { once: true });
        });
      }

      return;
    }
    const response = await this.requestFetch(`${this.connection.baseUrl.replace(/\/$/, '')}/__artis/events`, { headers: { Authorization: `Bearer ${this.connection.token}`, ...this.connection.headers, 'X-Artis-Workspace-Token': this.connection.token }, signal });

    if (!response.ok || !response.body) {
      throw new WorkspaceError('STREAM_FAILED', `无法订阅工作区 (${response.status})`);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = '';

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          return;
        }
        pending += decoder.decode(value, { stream: true });
        let boundary: number;

        while ((boundary = pending.indexOf('\n\n')) !== -1) {
          const block = pending.slice(0, boundary);

          pending = pending.slice(boundary + 2);
          const data = block.split('\n').filter(line => line.startsWith('data: ')).map(line => line.slice(6)).join('\n');

          if (data) {
            yield parseJSON<WorkspaceEvent>(data);
          }
        }
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }
}
