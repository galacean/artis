import { createServer as createHTTPServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { lstat, mkdir, open, readFile, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'vite';
import type { Plugin } from 'vite';
import { parseJSON } from '../json.js';
import { WorkCompiler } from './work-compiler.js';
import { syncWorkspaceInstructions } from './scaffold.js';
import { WorkspaceConflicts } from './conflicts.js';
import { WORKSPACE_PROTOCOL_VERSION } from '../protocol-version.js';
import { WorkspaceRetention } from './retention.js';
import type { WorkspaceRetentionOptions } from './retention.js';
import { atomicWrite, canonicalRoot, fileFingerprint, hash, relativePath, safePath, stableRead } from './files.js';
import { WorkspaceError } from '../protocol.js';
import type {
  FileChange,
  RuntimeState,
  WorkspaceConfig,
  WorkspaceEvent,
  WorkspaceConflict,
  WorkspaceResolution,
} from '../protocol.js';
/** The root directory, identifier, and command-line arguments specified when starting the workspace service. */
export type RuntimeOptions = {
  root: string;
  workspaceId: string;
  host?: string;
  port?: number;
  token?: string;
  config?: WorkspaceConfig;
  allowedHosts?: string[];
  allowedOrigins?: string[];
  transportEnvelope?: boolean;
  retention?: WorkspaceRetentionOptions;
};
/** Check the workspace file location environment, manage snapshots, and handle synchronization during runtime. */
export type WorkspaceRuntime = {
  url: string;
  token: string;
  resourceToken: string;
  state(): RuntimeState;
  check(): Promise<RuntimeState>;
  close(): Promise<void>;
};
async function body(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    const bytes = Buffer.from(chunk as Uint8Array) as Buffer;

    size += bytes.length;
    if (size > 16 * 1024 * 1024) {
      throw new WorkspaceError('BODY_LIMIT', '请求超过 16 MiB。', 413);
    }
    chunks.push(bytes);
  }

  return parseJSON(Buffer.concat(chunks).toString() || '{}');
}
/** @hidden */
export function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}
/** @hidden */
export async function sendFile(request: IncomingMessage, response: ServerResponse, file: string, mediaType: string, immutable = true, options: { contentSecurityPolicy?: string; cacheControl?: string } = {}): Promise<void> {
  const info = await lstat(file);

  if (!info.isFile() || info.isSymbolicLink()) {
    throw new WorkspaceError('FILE_MISSING', '文件不存在。', 404);
  }
  response.setHeader('Content-Type', mediaType);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  if (mediaType === 'text/html' || mediaType === 'image/svg+xml') {
    response.setHeader('Content-Security-Policy', "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; object-src 'none'; base-uri 'none'");
  }
  if (options.contentSecurityPolicy !== undefined) { response.setHeader('Content-Security-Policy', options.contentSecurityPolicy); }
  response.setHeader('Cache-Control', options.cacheControl ?? (immutable ? 'private, max-age=31536000, immutable' : 'no-store'));
  response.setHeader('Accept-Ranges', 'bytes');
  let start = 0;
  let end = info.size - 1;

  if (request.headers.range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range);

    if (!match || !match[1] && !match[2]) {
      response.writeHead(416, { 'Content-Range': `bytes */${info.size}` });
      response.end();

      return;
    }
    if (!match[1]) {
      start = Math.max(0, info.size - Number(match[2]));
    } else {
      start = Number(match[1]);
      if (match[2]) {
        end = Math.min(end, Number(match[2]));
      }
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= info.size) {
      response.writeHead(416, { 'Content-Range': `bytes */${info.size}` });
      response.end();

      return;
    }
    response.statusCode = 206;
    response.setHeader('Content-Range', `bytes ${start}-${end}/${info.size}`);
  }
  response.setHeader('Content-Length', Math.max(0, end - start + 1));
  if (request.method === 'HEAD' || info.size === 0) {
    response.end();

    return;
  }
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(file, { start, end });

    stream.on('error', reject);
    response.on('close', () => { stream.destroy(); resolve(); });
    response.on('finish', resolve);
    stream.pipe(response);
  });
}
/** Start the workspace service in the environment where the file is located, applicable to local and sandbox environments. */
export async function startWorkspaceRuntime(options: RuntimeOptions): Promise<WorkspaceRuntime> {
  const root = await canonicalRoot(options.root);
  const conflicts = new WorkspaceConflicts(root);
  const token = options.token ?? randomBytes(32).toString('base64url');
  const resourceToken = randomBytes(32).toString('base64url');
  const instanceId = randomUUID();
  const compiler = new WorkCompiler(root, options.workspaceId, options.config);
  const retention = new WorkspaceRetention(root, options.retention);
  let seq = 0;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let maintenanceTimer: ReturnType<typeof setInterval> | undefined;
  let tail = Promise.resolve();
  let watchPending = false;
  let state: RuntimeState = { protocolVersion: WORKSPACE_PROTOCOL_VERSION, instanceId, workspaceId: options.workspaceId, resourceToken, status: 'starting', diagnostics: [], works: [] };
  const clients = new Set<ServerResponse>();
  let shutdown: (() => Promise<void>) | undefined;
  const notify = (): void => {
    if (closed) { return; }
    const event: WorkspaceEvent = { instanceId, seq: ++seq, type: 'state', state };

    for (const client of clients) {
      client.write(`id: ${instanceId}:${seq}\ndata: ${JSON.stringify(event)}\n\n`);
    }
  };
  const serial = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = tail.then(operation);

    tail = result.then(() => undefined, () => undefined);

    return result;
  };
  const maintain = async (): Promise<void> => {
    if (closed) { return; }
    try {
      state = { ...state, storage: await retention.collect(compiler.works), diagnostics: state.diagnostics.filter(value => value.code !== 'STORAGE_MAINTENANCE_FAILED') };
    } catch (error) {
      state = { ...state, diagnostics: [...state.diagnostics.filter(value => value.code !== 'STORAGE_MAINTENANCE_FAILED'), { code: 'STORAGE_MAINTENANCE_FAILED', severity: 'warning', message: error instanceof Error ? error.message : String(error) }] };
    }
    notify();
  };
  const compile = async (): Promise<RuntimeState> => {
    if (closed) {
      return state;
    }
    state = { ...state, status: 'checking', diagnostics: [] };
    notify();
    try {
      await compiler.scan();
      state = { ...state, status: compiler.works.some(work => work.status === 'invalid') ? 'invalid' : 'ready', works: compiler.works, diagnostics: [], validationId: (state.validationId ?? 0) + 1 };
    } catch (error) {
      state = { ...state, status: 'invalid', diagnostics: [{ code: error instanceof WorkspaceError ? error.code : 'SCAN_FAILED', message: error instanceof Error ? error.message : String(error) }] };
    }
    if (compiler.works.some(work => work.status === 'missing')) { schedule(); }
    notify();

    return state;
  };
  const schedule = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (watchPending) { return; }
      watchPending = true;
      void serial(async () => { watchPending = false; await compile(); });
    }, 180);
  };
  const check = async (): Promise<RuntimeState> => {
 clearTimeout(timer);

 return compile();
};
  const matches = (value: string, expected: string): boolean => {
    const a = Buffer.from(value);
    const b = Buffer.from(expected);

    return a.length === b.length && timingSafeEqual(a, b);
  };
  const controls = (request: IncomingMessage): boolean => matches(request.headers.authorization?.replace(/^Bearer /, '') ?? '', token) || matches(String(request.headers['x-artis-workspace-token'] ?? ''), token);
  const authorized = (request: IncomingMessage, url: URL): boolean => controls(request) || ((request.method === 'GET' || request.method === 'HEAD') && (url.pathname.startsWith('/__artis/g/') || url.pathname.startsWith('/__artis/files/')) && matches(url.searchParams.get('access') ?? '', resourceToken));
  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const url = new URL(request.url ?? '/', 'http://workspace.invalid');

    response.setHeader('Access-Control-Allow-Origin', request.headers.origin ?? '*');
    if (request.headers.origin && options.allowedOrigins?.includes(request.headers.origin)) {
      response.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Headers', 'Authorization,X-Artis-Workspace-Token,Content-Type,Range,X-Expected-Hash');
    response.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,POST,PUT,OPTIONS');
    if (request.method === 'OPTIONS') {
      response.writeHead(204);
      response.end();

      return;
    }
    // Some authenticated port gateways discard application authentication headers.
    // The optional carrier validates the same control token before normal routing.
    if (url.pathname === '/__artis/transport' && request.method === 'POST' && options.transportEnvelope) {
      const packet = await body(request) as { token?: string; path?: string; method?: string; headers?: Record<string,string>; body?: string };

      if (typeof packet.token !== 'string' || !matches(packet.token, token)) { throw new WorkspaceError('UNAUTHORIZED', '需要工作区访问凭证。', 401); }
      if (typeof packet.path !== 'string' || !packet.path.startsWith('/__artis/') || packet.path.split('?')[0] === '/__artis/transport' || !['GET','HEAD','POST','PUT'].includes(packet.method ?? '')) { throw new WorkspaceError('TRANSPORT_INVALID', '无效的工作区传输请求。'); }
      const bytes = packet.body ? Buffer.from(packet.body, 'base64') : Buffer.alloc(0);
      const inner = Object.assign(Readable.from(bytes.length ? [bytes] : []), {
        method: packet.method, url: packet.path, socket: request.socket,
        headers: { ...request.headers, authorization: `Bearer ${token}`, 'x-artis-workspace-token': token, 'content-length': String(bytes.length), 'content-type': packet.headers?.['Content-Type'] ?? 'application/json', ...(packet.headers?.Range ? { range: packet.headers.Range } : {}), ...(packet.headers?.['X-Expected-Hash'] ? { 'x-expected-hash': packet.headers['X-Expected-Hash'] } : {}) },
      }) as unknown as IncomingMessage;

      await handle(inner, response);

      return;
    }
    if (!authorized(request, url)) {
      throw new WorkspaceError('UNAUTHORIZED', '需要工作区访问凭证。', 401);
    }
    const route = url.pathname;

    if (route === '/__artis/leases' && request.method === 'POST') {
      const input = await body(request) as { action?: string; generationId?: string; leaseId?: string };
      const result = await serial(async () => {
        if (input.action === 'acquire' && typeof input.generationId === 'string') { return { leaseId: await retention.acquire(input.generationId) }; }
        if (typeof input.leaseId !== 'string') { throw new WorkspaceError('LEASE_INVALID', '需要有效的候选传输租约。'); }
        if (input.action === 'renew') { retention.renew(input.leaseId); } else if (input.action === 'release') { retention.release(input.leaseId); } else { throw new WorkspaceError('LEASE_INVALID', '未知的租约操作。'); }

        return { status: 'received' };
      });

      json(response, 200, result);

      return;
    }

    if (route === '/__artis/synchronization' && request.method === 'POST') {
      const value = await body(request) as { workId: string; generationId: string; status: 'saved' | 'conflict'; revision?: number; message?: string };

      await serial(async () => {
        if (!['saved', 'conflict'].includes(value.status)) { throw new WorkspaceError('SYNCHRONIZATION_INVALID', '未知的同步状态。'); }
        await retention.synchronize(value.workId, value.generationId, value.status);
        const work = compiler.works.find(work => work.workId === value.workId);

        if (work?.generation?.id === value.generationId) { work.synchronization = value; state = { ...state, works: compiler.works }; notify(); }
      });
      json(response, 200, { status: 'received' });

      return;
    }

    if (route === '/__artis/canvas.json' && request.method === 'GET') {
      json(response, 200, state);

      return;
    }
    if (route.startsWith('/__artis/files/') && (request.method === 'GET' || request.method === 'HEAD')) {
      const relative = relativePath(decodeURIComponent(route.slice('/__artis/files/'.length)));
      const selectedHash = url.searchParams.get('hash') ?? '';

      if (!/^[a-f0-9]{64}$/.test(selectedHash)) { throw new WorkspaceError('RESOURCE_MISSING', '需要固定资源 hash。', 404); }
      const release = await serial(async () => retention.hold(selectedHash));

      try {
        const resource = await readFile(path.join(root, '.artis/cache/resources', selectedHash + '.json'), 'utf8').then(value => parseJSON<{ mediaType: string }>(value)).catch(() => undefined);

        if (!resource && !controls(request)) { throw new WorkspaceError('FORBIDDEN', '资源凭证不能读取项目源码。', 403); }
        const cachedFile = path.join(root, '.artis/cache/objects', selectedHash);

        if (!await lstat(cachedFile).catch(() => undefined)) { throw new WorkspaceError('RESOURCE_MISSING', `固定文件不存在：${relative}`, 404); }
        await sendFile(request, response, cachedFile, resource?.mediaType ?? 'application/octet-stream');
      } finally { release(); }

      return;
    }

    if (route === '/__artis/fingerprint' && request.method === 'GET') {
      const file = relativePath(url.searchParams.get('path') ?? '');

      if (file.startsWith('.') && file !== '.gitignore' || file.startsWith('node_modules/')) {
        throw new WorkspaceError('PATH_INVALID', '不能探测保留路径。');
      }
      const selected = await fileFingerprint(root, file).catch(error => {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          return { path: file, hash: null, size: 0 };
        }
        throw error;
      });

      json(response, 200, selected);

      return;
    }
    if (route === '/__artis/conflicts' && request.method === 'GET') {
      json(response, 200, await serial(() => conflicts.list()));

      return;
    }
    if (route === '/__artis/conflicts' && request.method === 'POST') {
      const input = await body(request) as { path?: unknown };

      if (typeof input.path !== 'string') { throw new WorkspaceError('PATH_INVALID', '需要冲突文件路径。'); }
      json(response, 200, await serial(() => conflicts.review(input.path as string)));

      return;
    }
    if (route === '/__artis/merge' && request.method === 'POST') {
      const input = await body(request) as { reviewId?: unknown; content?: unknown };

      if (typeof input.reviewId !== 'string' || input.content !== null && typeof input.content !== 'string') { throw new WorkspaceError('MERGE_INVALID', '需要查看凭据和合并后的文本。'); }
      const result = await serial(() => conflicts.merge(input.reviewId as string, input.content as string | null));

      schedule();
      json(response, 200, result);

      return;
    }
    if (route === '/__artis/resolutions' && request.method === 'GET') {
      json(response, 200, parseJSON(await readFile(path.join(root, '.artis/resolutions.json'), 'utf8').catch(() => '[]')));

      return;
    }
    if (route === '/__artis/resolve' && request.method === 'POST') {
      const input = await body(request) as {
        path?: unknown;
      };

      if (typeof input.path !== 'string') {
        throw new WorkspaceError('PATH_INVALID', '需要已合并的文件路径。');
      }
      const selected = relativePath(input.path);
      const conflicts = parseJSON<WorkspaceConflict[]>(await readFile(path.join(root, '.artis/context/conflicts.json'), 'utf8').catch(() => '[]'));
      const conflict = conflicts.find(value => value.path === selected);

      if (!conflict) {
        throw new WorkspaceError('CONFLICT_MISSING', '文件没有待处理的上游冲突。');
      }
      const current = await fileFingerprint(root, selected).catch(error => {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          return { hash: null };
        }
        throw error;
      });
      const resolution: WorkspaceResolution = { path: selected, acceptedHash: conflict.acceptedHash, draftHash: current.hash };
      const resolutions = parseJSON<WorkspaceResolution[]>(await readFile(path.join(root, '.artis/resolutions.json'), 'utf8').catch(() => '[]'));

      await atomicWrite(path.join(root, '.artis/resolutions.json'), JSON.stringify([...resolutions.filter(value => value.path !== selected), resolution]));
      json(response, 200, resolution);

      return;
    }
    if (route === '/__artis/prepare-agent' && request.method === 'POST') {
      const input = await body(request) as { instructionFormat?: unknown; plugins?: import('../plugins.js').WorkspacePlugin[]; retained?: Record<string, string> };

      if (input.instructionFormat !== 'AGENTS.md' && input.instructionFormat !== 'CLAUDE.md') { throw new WorkspaceError('INSTRUCTION_FORMAT_INVALID', '需要明确的工作区指令格式：AGENTS.md 或 CLAUDE.md。'); }
      const instructionFormat = input.instructionFormat;

      const instructionsHash = await serial(() => syncWorkspaceInstructions(root, instructionFormat, input.plugins, input.retained));

      json(response, 200, { instructionsHash });

      return;
    }
    const upstream = route.startsWith('/__artis/upstream/');

    if ((route.startsWith('/__artis/upload/') || upstream) && request.method === 'PUT') {
      const selected = relativePath(decodeURIComponent(route.slice((upstream ? '/__artis/upstream/' : '/__artis/upload/').length)));

      if (upstream && !/^\d+\/.+/.test(selected)) {
        throw new WorkspaceError('PATH_INVALID', '上游副本需要项目修订。');
      }
      const relative = upstream ? `.artis/upstream/${selected}` : selected;

      if (!upstream && (/^(?:\.artis|\.git|node_modules|skills|\.agents|\.claude)(?:\/|$)/.test(relative) || relative.startsWith('.env'))) {
        throw new WorkspaceError('PATH_INVALID', '不能写入保留路径。');
      }
      const expected = request.headers['x-expected-hash'];

      if (typeof expected !== 'string' || expected !== 'missing' && !/^[a-f0-9]{64}$/.test(expected)) {
        throw new WorkspaceError('BASELINE_REQUIRED', '上传需要文件基线。');
      }
      const digest = createHash('sha256');
      const staging = await safePath(root, `.artis/uploads/${randomUUID()}`);

      await mkdir(path.dirname(staging), { recursive: true });
      const output = await open(staging, 'wx', 0o600);
      let size = 0;

      try {
        for await (const chunk of request) {
          const bytes = Buffer.from(chunk as Uint8Array) as Buffer;

          size += bytes.length;
          if (size > (options.config?.maxFileBytes ?? 512 * 1024 * 1024)) {
            throw new WorkspaceError('FILE_LIMIT', '上传超过工作区大小限制。', 413);
          }
          digest.update(bytes);
          await output.writeFile(bytes);
        }
        await output.close();
        const uploaded = digest.digest('hex');

        if (request.headers['x-content-sha256'] !== undefined && request.headers['x-content-sha256'] !== uploaded) {
          throw new WorkspaceError('INPUT_MISMATCH', 'Workspace upload checksum mismatch.', 409);
        }
        await serial(async () => {
          const file = await safePath(root, relative);
          const actual = await fileFingerprint(root, relative).then(value => value.hash).catch(error => {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return 'missing'; }
            throw error;
          });

          if (actual === uploaded) { return; }
          if (actual !== expected) {
            throw new WorkspaceError('FILE_CONFLICT', `文件已有修改，保留草稿：${relative}`, 409);
          }
          await mkdir(path.dirname(file), { recursive: true });
          await rename(staging, file);
        });
      } finally {
        await output.close().catch(() => undefined);
        await rm(staging, { force: true });
      }
      schedule();
      json(response, 200, { status: 'saved' });

      return;
    }
    if (route === '/__artis/state' && request.method === 'GET') {
      json(response, 200, state);

      return;
    }
    // Control token only. Enumerate files, never follow links or expose arbitrary filesystem roots.
    if (route === '/__artis/source-files' && request.method === 'GET') {
      const relative = relativePath(url.searchParams.get('directory') ?? '');

      if (!/^(output|scratch|references)\//.test(relative)) { throw new WorkspaceError('PATH_INVALID', 'Invalid source directory.'); }
      const directory = await safePath(root, relative);
      const paths: string[] = [];
      const visit = async (current: string, prefix: string, depth: number): Promise<void> => {
        if (depth > 16) { throw new WorkspaceError('FILE_LIMIT', 'Source tree is too deep.'); }
        const entries = await readdir(current, { withFileTypes: true });

        for (const entry of entries) {
          if (entry.isSymbolicLink()) { throw new WorkspaceError('SYMLINK_REJECTED', 'Source directory contains a symbolic link.'); }
          if (entry.isDirectory()) { await visit(path.join(current, entry.name), prefix + entry.name + '/', depth + 1); } else if (entry.isFile()) { paths.push(prefix + entry.name); }
          if (paths.length > 1024) { throw new WorkspaceError('FILE_LIMIT', 'Too many source files.'); }
        }
      };

      try { await visit(directory, '', 0); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; } }
      json(response, 200, paths.sort());

      return;
    }
    if (route === '/__artis/file' && request.method === 'GET') {
      const relative = relativePath(url.searchParams.get('path') ?? 'works/untitled.tsx');

      if (/^(?:\.artis|\.git|node_modules|skills|\.agents|\.claude)(?:\/|$)/.test(relative) || relative.startsWith('.env')) {
        throw new WorkspaceError('PATH_INVALID', '不能通过源码接口读取保留路径。');
      }
      const bytes = await stableRead(root, relative, 2 * 1024 * 1024);

      json(response, 200, { path: relative, content: new TextDecoder('utf-8', { fatal: true }).decode(bytes), hash: hash(bytes) });

      return;
    }
    if (route === '/__artis/stop' && request.method === 'POST') {
      json(response, 200, { status: 'stopping' });
      setImmediate(() => { void shutdown?.(); });

      return;
    }
    if (route === '/__artis/events' && request.method === 'GET') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
      clients.add(response);
      response.write(`data: ${JSON.stringify({ instanceId, seq, type: 'state', state })}\n\n`);
      const heartbeat = setInterval(() => response.write(': heartbeat\n\n'), 15000);

      response.on('close', () => { clearInterval(heartbeat); clients.delete(response); });

      return;
    }
    if (route === '/__artis/check' && request.method === 'POST') {
      clearTimeout(timer);
      json(response, 200, await serial(check));

      return;
    }
    if (route === '/__artis/verify' && request.method === 'POST') {
      const input = await body(request) as { generationId?: string };
      const verified = await serial(async () => {
        const work = compiler.works.find(work => work.status === 'ready' && work.generation?.id === input.generationId);

        if (!work?.generation) { throw new WorkspaceError('CANDIDATE_CHANGED', '作品候选已变化。', 409); }
        await compiler.verify(work.generation);

        return work;
      });

      json(response, 200, verified);

      return;
    }
    if (route === '/__artis/context' && request.method === 'GET') {
      const context = parseJSON<{ items?: unknown[]; resources?: { path: string; reference?: string; names?: string[]; mimeType?: string; size?: number; origins?: string[]; availableLocally?: boolean }[]; works?: { workId: string; deleted: boolean }[] }>(await readFile(path.join(root, '.artis/context/canvas.json'), 'utf8').catch(error => {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return '{}'; }
        throw error;
      }));

      const view = url.searchParams.get('view');
      const inputs = (context.resources ?? []).map(({ path, reference, names, mimeType, size, origins, availableLocally }) =>
        ({ path, reference, names, mimeType, size, origins, availableLocally }));
      const works = (context.works ?? []).map(({ workId, deleted }) => ({ workId, deleted }));

      json(response, 200, view === 'inputs' ? { inputs } : view === 'works' ? { works } :
        { items: context.items ?? [], inputs, works, conflicts: await conflicts.list() });

      return;
    }
    if (route === '/__artis/context' && request.method === 'POST') {
      const value = await body(request);

      await serial(async () => {
        await atomicWrite(path.join(root, '.artis/context/canvas.json'), JSON.stringify(value));
        await atomicWrite(path.join(root, '.artis/context/works.json'), JSON.stringify((value as { works?: unknown }).works ?? []));
        await atomicWrite(path.join(root, '.artis/context/resources.json'), JSON.stringify((value as {
          resources?: unknown;
        }).resources ?? []));
        await atomicWrite(path.join(root, '.artis/context/conflicts.json'), JSON.stringify((value as {
          conflicts?: unknown;
        }).conflicts ?? []));
      });
      json(response, 200, { status: 'saved' });

      return;
    }
    if (route === '/__artis/files' && request.method === 'POST') {
      const changes = await body(request) as FileChange[];

      if (!Array.isArray(changes) || changes.length > 200) {
        throw new WorkspaceError('CHANGES_INVALID', '文件变更必须为数组。');
      }
      await serial(async () => {
        const seen = new Set<string>();
        const prepared: {
          file: string;
          old: Buffer | null;
          content: Buffer | null;
        }[] = [];

        for (const change of changes) {
          const relative = relativePath(change.path);

          if (/^(?:\.artis|\.git|node_modules|skills|\.agents|\.claude)(?:\/|$)/.test(relative) || relative.startsWith('.env') || seen.has(relative) || change.content !== null && typeof change.content !== 'string') {
            throw new WorkspaceError('CHANGES_INVALID', '不允许修改保留路径或重复文件。');
          }
          seen.add(relative);
          const file = await safePath(root, relative);
          const old = await readFile(file).catch(error => {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
              return null;
            }
            throw error;
          });

          if ((old === null ? null : hash(old)) !== change.expectedHash) {
            throw new WorkspaceError('FILE_CONFLICT', `文件已有修改，保留草稿：${relative}`, 409);
          }
          prepared.push({ file, old, content: change.content === null ? null : Buffer.from(change.content, change.encoding === 'base64' ? 'base64' : 'utf8') });
        }
        const applied: typeof prepared = [];

        try {
          for (const change of prepared) {
            applied.push(change);
            if (change.content === null) {
              await rm(change.file, { force: true });
            } else {
              await atomicWrite(change.file, change.content);
            }
          }
        } catch (error) {
          for (const change of applied.reverse()) {
            if (change.old === null) {
              await rm(change.file, { force: true });
            } else {
              await atomicWrite(change.file, change.old);
            }
          }
          throw error;
        }
      });
      schedule();
      json(response, 200, { status: 'saved' });

      return;
    }
    const match = /^\/__artis\/g\/(g-[a-f0-9]{32})\/(canvas\.json|files\/(.+))$/.exec(route);

    if (match && (request.method === 'GET' || request.method === 'HEAD')) {
      const release = await serial(async () => retention.hold(match[1]));

      try {
        const directory = path.join(root, '.artis/generations', match[1]);
        const generation = parseJSON<import('../protocol.js').Generation>(await readFile(path.join(directory, 'generation.json'), 'utf8'));

        if (match[2] === 'canvas.json') {
          if (!controls(request)) {
            throw new WorkspaceError('FORBIDDEN', '资源凭证不能读取源码清单。', 403);
          }
          json(response, 200, generation);

          return;
        }
        const file = relativePath(decodeURIComponent(match[3]));
        const resource = generation.resources.find(resource => resource.path === file);
        const source = generation.sources.find(source => source.path === file);

        if (!resource && !controls(request)) {
          throw new WorkspaceError('FORBIDDEN', '资源凭证不能读取项目源码。', 403);
        }
        if (!resource && !source) {
          throw new WorkspaceError('RESOURCE_MISSING', '文件未包含在 generation 中。', 404);
        }
        await sendFile(request, response, await safePath(path.join(directory, 'files'), file), resource?.mediaType ?? 'application/octet-stream');
      } finally { release(); }

      return;
    }
    throw new WorkspaceError('NOT_FOUND', '接口不存在。', 404);
  };
  const plugin: Plugin = {
    name: 'artis-workspace', configureServer(server) {
      server.middlewares.use((request, response) => {
        void handle(request, response).catch(error => {
          if (response.headersSent) {
            response.destroy();

            return;
          }
          json(response, error instanceof WorkspaceError ? error.status : 500, { code: error instanceof WorkspaceError ? error.code : 'RUNTIME_ERROR', message: error instanceof Error ? error.message : String(error) });
        });
      });
      server.watcher.on('all', (_event, file) => {
        const relative = path.relative(root, file).split(path.sep).join('/');

        if (!relative.startsWith('../') && !relative.endsWith('.tmp') && /^(?:works|output|references)(?:\/|$)/.test(relative)) {
          schedule();
        }
      });
    },
  };
  const server = await createServer({ root, configFile: false, appType: 'custom', logLevel: 'silent', plugins: [plugin], server: { middlewareMode: true, hmr: false, ws: false, allowedHosts: options.allowedHosts ?? [], watch: { ignored: ['**/.artis/**', '**/scratch/**', '**/skills/**'] } } });
  const http = createHTTPServer(server.middlewares);

  await new Promise<void>((resolve, reject) => { http.once('error', reject); http.listen(options.port ?? 0, options.host ?? '127.0.0.1', resolve); });
  const address = http.address() as {
    port: number;
  };

  await serial(compile);
  await serial(maintain);
  let maintenancePending = false;

  maintenanceTimer = setInterval(() => {
    if (closed || maintenancePending) { return; }
    maintenancePending = true;
    void serial(maintain).finally(() => { maintenancePending = false; });
  }, retention.policy.maintenanceIntervalMs);
  maintenanceTimer.unref();
  shutdown = async () => {
    if (closed) {
      return;
    }
    closed = true;
    clearTimeout(timer);
    clearInterval(maintenanceTimer);
    for (const client of clients) {
      client.end();
    }
    const stopped = new Promise<void>((resolve, reject) => http.close(error => error ? reject(error) : resolve()));

    http.closeAllConnections();
    await server.close();
    await tail;
    await stopped;
    state = { ...state, status: 'closed' };
  };

  return {
    url: `http://${options.host && options.host !== '0.0.0.0' ? options.host : '127.0.0.1'}:${address.port}`, token, resourceToken,
    state: () => structuredClone(state), check: () => serial(check),
    close: shutdown,
  };
}
