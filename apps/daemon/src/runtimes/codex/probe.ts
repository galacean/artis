import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { getNonEmptyString, getRecord } from '../shared/values.js';

export type CodexAppServerProbeStatus = 'ok' | 'miss' | 'unsupported' | 'unknown' | 'timeout' | 'truncated' | 'process-exited' | 'error';

export type CodexAppServerProbeCapability = {
  status: CodexAppServerProbeStatus;
  message?: string;
  code?: number | string;
};

export type CodexAppServerProbeResult = {
  ok: boolean;
  initialize: CodexAppServerProbeCapability;
  threadStart: CodexAppServerProbeCapability;
  threadResume: CodexAppServerProbeCapability;
  interrupt: CodexAppServerProbeCapability;
  skills: CodexAppServerProbeCapability;
  compaction: CodexAppServerProbeCapability;
  dynamicTools: {
    supported: boolean | undefined;
    evidence: string;
  };
  threadId?: string;
};

export type JsonRpcRequest = {
  jsonrpc: '2.0';
  id: number;
  method: string;
  params?: unknown;
};

export type JsonRpcServerMessage = Record<string, unknown> & {
  id?: number;
  method: string;
  params?: unknown;
};

export type JsonRpcServerMessageHandler = (message: JsonRpcServerMessage) => unknown;

export type JsonRpcTransport = {
  /** Resolves once the process has exited and its final stdout frames have been read. */
  readonly exited?: Promise<void>;
  request (method: string, params?: unknown, timeoutMs?: number): Promise<unknown>;
  onServerMessage? (handler: JsonRpcServerMessageHandler): () => void;
  close (): void | Promise<void>;
};

export type CodexAppServerProbeOptions = {
  executablePath?: string;
  args?: string[];
  cwd?: string;
  environment?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  mode?: 'readiness' | 'diagnostics';
  transport?: JsonRpcTransport;
};

export class CodexAppServerJsonRpcError extends Error {
  readonly code: number;
  readonly data?: unknown;

  constructor (code: number, message: string, data?: unknown) {
    super(message);
    this.name = 'CodexAppServerJsonRpcError';
    this.code = code;
    this.data = data;
  }
}

export class CodexAppServerProtocolError extends Error {
  readonly code: 'TRUNCATED_JSON' | 'PROCESS_EXIT' | 'NO_RESPONSE' | 'INVALID_FRAME';

  constructor (code: 'TRUNCATED_JSON' | 'PROCESS_EXIT' | 'NO_RESPONSE' | 'INVALID_FRAME', message: string) {
    super(message);
    this.name = 'CodexAppServerProtocolError';
    this.code = code;
  }
}

function statusFromError (error: unknown): CodexAppServerProbeCapability {
  if (error instanceof CodexAppServerJsonRpcError) {
    if (error.code === -32601) {
      return { status: 'unsupported', code: error.code, message: error.message };
    }

    return { status: 'error', code: error.code, message: error.message };
  }
  if (error instanceof CodexAppServerProtocolError) {
    if (error.code === 'TRUNCATED_JSON') {
      return { status: 'truncated', code: error.code, message: error.message };
    }
    if (error.code === 'PROCESS_EXIT') {
      return { status: 'process-exited', code: error.code, message: error.message };
    }
    if (error.code === 'NO_RESPONSE') {
      return { status: 'timeout', code: error.code, message: error.message };
    }
  }

  return { status: 'error', message: error instanceof Error ? error.message : String(error) };
}

export type JsonRpcPendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
};

export function routeJsonRpcResponse (
  record: Record<string, unknown>,
  pending: Map<number, JsonRpcPendingRequest>,
): boolean {
  if (typeof record.id !== 'number') {
    return false;
  }
  const request = pending.get(record.id);

  if (!request) {
    return false;
  }

  clearTimeout(request.timeout);
  pending.delete(record.id);
  const error = getRecord(record.error);

  if (error) {
    const code = typeof error.code === 'number' ? error.code : -32000;

    request.reject(new CodexAppServerJsonRpcError(code, getNonEmptyString(error.message) ?? 'JSON-RPC error', error.data));
  } else {
    request.resolve(record.result);
  }

  return true;
}

export class StdioJsonRpcTransport implements JsonRpcTransport {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timeout: NodeJS.Timeout }>();
  private nextId = 1;
  private stdoutRemainder = '';
  private stderr = '';
  private closed = false;
  private readonly serverMessageHandlers = new Set<JsonRpcServerMessageHandler>();
  private readonly exit = Promise.withResolvers<void>();
  readonly exited = this.exit.promise;

  constructor (executablePath: string, args: string[], options: { cwd?: string; environment?: NodeJS.ProcessEnv } = {}) {
    this.child = spawn(executablePath, args, {
      cwd: options.cwd,
      env: options.environment,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.child.stdin.setDefaultEncoding('utf8');
    this.child.stdout.setEncoding('utf8');
    this.child.stderr.setEncoding('utf8');

    this.child.stdin.on('error', error => {
      this.failPending(new CodexAppServerProtocolError('PROCESS_EXIT', error.message));
    });
    this.child.stdout.on('data', (chunk: string) => this.receive(chunk));
    this.child.stderr.on('data', (chunk: string) => {
      this.stderr = `${this.stderr}${chunk}`.slice(-16_384);
    });

    this.child.once('error', error => {
      this.failPending(new CodexAppServerProtocolError('PROCESS_EXIT', error.message));
    });

    this.child.once('close', code => {
      this.closed = true;
      this.exit.resolve();
      const message = this.stderr.trim() ? `app-server exited with code ${code ?? 'unknown'}: ${this.stderr.trim().slice(0, 512)}` : `app-server exited with code ${code ?? 'unknown'}`;

      if (this.stdoutRemainder.trim().length > 0) {
        this.failPending(new CodexAppServerProtocolError('TRUNCATED_JSON', 'Truncated JSON-RPC frame received before app-server exit'));
      } else {
        this.failPending(new CodexAppServerProtocolError('PROCESS_EXIT', message));
      }
    });
  }

  private receive (chunk: string): void {
    this.stdoutRemainder += chunk;

    while (true) {
      const newline = this.stdoutRemainder.indexOf('\n');

      if (newline === -1) {
        return;
      }
      const line = this.stdoutRemainder.slice(0, newline).trim();

      this.stdoutRemainder = this.stdoutRemainder.slice(newline + 1);
      if (line.length === 0) {
        continue;
      }

      let message: unknown;

      try {
        message = JSON.parse(line);
      } catch {
        this.failPending(new CodexAppServerProtocolError('INVALID_FRAME', 'Invalid JSON-RPC frame received'));
        continue;
      }

      const record = getRecord(message);

      if (record) {
        if (routeJsonRpcResponse(record, this.pending)) {
          continue;
        }
        const method = getNonEmptyString(record.method);

        if (method) {
          const serverMessage: JsonRpcServerMessage = {
            ...record,
            id: typeof record.id === 'number' ? record.id : undefined,
            method,
            ...(Object.hasOwn(record, 'params') ? { params: record.params } : {}),
          };

          void this.handleServerMessage(serverMessage);
        }
      }
    }
  }

  private async handleServerMessage (message: JsonRpcServerMessage): Promise<void> {
    if (typeof message.id !== 'number') {
      await Promise.all([...this.serverMessageHandlers].map(handler => Promise.resolve(handler(message)).catch(() => undefined)));

      return;
    }

    try {
      const result = await Promise.all([...this.serverMessageHandlers].map(handler => Promise.resolve(handler(message))));

      if (this.closed || this.child.stdin.destroyed) {
        return;
      }
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, result: result.find(value => value !== undefined) ?? {} })}\n`);
    } catch (error) {
      if (this.closed || this.child.stdin.destroyed) {
        return;
      }
      const rpcError = error instanceof CodexAppServerJsonRpcError
        ? error
        : new CodexAppServerJsonRpcError(-32000, error instanceof Error ? error.message : String(error));

      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: rpcError.code, message: rpcError.message, ...(rpcError.data === undefined ? {} : { data: rpcError.data }) } })}\n`);
    }
  }

  onServerMessage (handler: JsonRpcServerMessageHandler): () => void {
    this.serverMessageHandlers.add(handler);

    return () => this.serverMessageHandlers.delete(handler);
  }

  private failPending (error: Error): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(error);
    }
    this.pending.clear();
  }

  request (method: string, params?: unknown, timeoutMs = 5_000): Promise<unknown> {
    if (this.closed) {
      return Promise.reject(new CodexAppServerProtocolError('PROCESS_EXIT', 'app-server transport is closed'));
    }

    const id = this.nextId;

    this.nextId += 1;
    const message: JsonRpcRequest = { jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) };

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new CodexAppServerProtocolError('NO_RESPONSE', `No JSON-RPC response for ${method} within ${timeoutMs} ms`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timeout });

      try {
        this.child.stdin.write(`${JSON.stringify(message)}\n`);
      } catch (error) {
        clearTimeout(timeout);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  close (): void {
    if (this.closed) {
      this.failPending(new CodexAppServerProtocolError('PROCESS_EXIT', 'app-server transport is closed'));

      return;
    }
    this.closed = true;
    if (!this.child.killed) {
      this.child.kill('SIGTERM');
      const sigkill = setTimeout(() => {
        if (this.child.exitCode === null && this.child.signalCode === null) {
          this.child.kill('SIGKILL');
        }
      }, 1_000);

      sigkill.unref();
    }
  }
}

function resumeMissStatus (error: unknown): CodexAppServerProbeCapability {
  if (error instanceof CodexAppServerJsonRpcError) {
    return { status: 'miss', code: error.code, message: error.message };
  }

  return statusFromError(error);
}

export async function probeCodexAppServer (options: CodexAppServerProbeOptions = {}): Promise<CodexAppServerProbeResult> {
  const timeoutMs = options.timeoutMs ?? 5_000;
  const executablePath = options.executablePath ?? 'codex';
  const args = options.args ?? ['app-server'];
  const transport = options.transport ?? new StdioJsonRpcTransport(executablePath, args, {
    cwd: options.cwd,
    environment: options.environment,
  });

  const result: CodexAppServerProbeResult = {
    ok: false,
    initialize: { status: 'error' },
    threadStart: { status: 'error' },
    threadResume: { status: 'error' },
    interrupt: { status: 'error' },
    skills: { status: 'error' },
    compaction: {
      status: 'unknown',
      message: 'No compaction RPC is invoked by this no-model probe',
    },
    dynamicTools: {
      supported: undefined,
      evidence: 'No thread/start probe completed',
    },
  };

  try {
    try {
      await transport.request('initialize', {
        clientInfo: { name: 'artis-p2-probe', title: 'Artis P2 local probe', version: '0.0.0' },
        capabilities: { experimentalApi: true },
      }, timeoutMs);
      result.initialize = { status: 'ok' };
    } catch (error) {
      result.initialize = statusFromError(error);

      return result;
    }

    try {
      const threadStart = await transport.request('thread/start', {
        cwd: options.cwd ?? process.cwd(),
        ephemeral: true,
        dynamicTools: [],
      }, timeoutMs);

      result.threadStart = { status: 'ok' };
      result.dynamicTools = {
        supported: true,
        evidence: 'thread/start accepted dynamicTools: []',
      };
      const thread = getRecord(getRecord(threadStart)?.thread);

      result.threadId = getNonEmptyString(thread?.id);
    } catch (error) {
      result.threadStart = statusFromError(error);
      result.dynamicTools = {
        supported: false,
        evidence: 'thread/start rejected the dynamicTools probe parameter',
      };

      return result;
    }

    result.ok = result.initialize.status === 'ok' && result.threadStart.status === 'ok';
    if (options.mode === 'readiness') { return result; }

    const missingThreadId = `p2-missing-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    try {
      await transport.request('thread/resume', { threadId: missingThreadId, cwd: options.cwd ?? process.cwd() }, timeoutMs);
      result.threadResume = { status: 'ok', message: 'Resume unexpectedly found a probe-only missing thread ID' };
    } catch (error) {
      result.threadResume = resumeMissStatus(error);
    }

    if (result.threadId) {
      try {
        await transport.request('turn/interrupt', { threadId: result.threadId, turnId: 'p2-probe-no-live-turn' }, timeoutMs);
        result.interrupt = { status: 'ok', message: 'turn/interrupt accepted the probe IDs' };
      } catch (error) {
        const capability = statusFromError(error);

        result.interrupt = capability.status === 'unsupported'
          ? capability
          : { status: 'error', code: capability.code, message: capability.message };
      }

    }

    try {
      await transport.request('skills/list', { cwds: [options.cwd ?? process.cwd()], forceReload: false }, timeoutMs);
      result.skills = { status: 'ok' };
    } catch (error) {
      result.skills = statusFromError(error);
    }

    return result;
  } finally {
    await transport.close();
  }
}
