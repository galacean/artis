import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import type { RuntimeBudget } from '@galacean/artis-app-server/runtime';
import { getRecord, getString } from '../shared/values.js';
import { agyError, classifyAgyRpcFailure } from './failure.js';

type PendingRequest = {
  resolve (result: Record<string, unknown>): void;
  reject (error: Error): void;
  timer: ReturnType<typeof setTimeout>;
  timeout: number;
  method: string;
}

/** One run owns one ACP process; no credentials or tokens enter JSON-RPC messages. */
export class AgyACPClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, PendingRequest>();
  private nextId = 0;
  private buffer = '';
  private stderr = '';
  private tail = Promise.resolve();
  private closed = false;
  private failure?: Error;
  private shutdown?: Promise<void>;
  private waitingForReceipt = false;

  constructor (
    executablePath: string,
    cwd: string,
    environment: NodeJS.ProcessEnv,
    private readonly budget: RuntimeBudget,
    private readonly onMessage: (message: Record<string, unknown>) => Promise<void>,
  ) {
    this.child = spawn(executablePath, ['acp', '--sandbox'], {
      cwd, env: environment, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32',
    });
    this.child.stdout.setEncoding('utf8');
    this.child.stderr.setEncoding('utf8');
    this.child.stdout.on('data', (chunk: string) => {
      if (this.closed) { return; }
      try {
        this.budget.output(chunk);
        this.buffer += chunk;
        let newline = this.buffer.indexOf('\n');

        while (newline >= 0) {
          const line = this.buffer.slice(0, newline).trim();

          this.buffer = this.buffer.slice(newline + 1);
          if (line.length > 0) {
            const message = getRecord(JSON.parse(line));

            if (!message || message.jsonrpc !== '2.0') {
              throw agyError('AGY_INVALID_OUTPUT', 'agy returned an invalid ACP message.');
            }
            this.tail = this.tail.then(() => this.dispatch(message));
            void this.tail.catch(error => { this.fail(error instanceof Error ? error : new Error(String(error))); });
          }
          newline = this.buffer.indexOf('\n');
        }
      } catch (error) {
        this.fail(error instanceof SyntaxError ? agyError('AGY_INVALID_OUTPUT', 'agy returned invalid ACP JSON.') : error instanceof Error ? error : new Error(String(error)));
      }
    });
    this.child.stderr.on('data', (chunk: string) => { this.stderr = (this.stderr + chunk).slice(-8_192); });
    this.child.on('error', error => this.fail(agyError('AGY_UNAVAILABLE', `Could not start agy CLI: ${error.message}`)));
    this.child.stdin.on('error', error => this.fail(agyError('AGY_EXECUTION_FAILED', `agy input transport failed: ${error.message}`)));
    this.child.on('close', () => {
      void this.tail.finally(() => {
        if (!this.closed) {
          this.fail(agyError('AGY_EXECUTION_FAILED', this.stderr || 'ACP connection closed before the task completed.'));
        }
      }).catch(() => undefined);
    });
  }

  private async dispatch (message: Record<string, unknown>): Promise<void> {
    if (this.closed) { return; }
    if (message.method !== undefined) {
      const update = getRecord(getRecord(message.params)?.update);
      const progress = message.method === 'session/request_permission' || ['agent_message_chunk', 'agent_thought_chunk', 'tool_call', 'tool_call_update'].includes(getString(update?.sessionUpdate) ?? '');

      for (const [id, request] of this.pending) {
        if (request.method === 'session/prompt' && progress && !this.waitingForReceipt) {
          clearTimeout(request.timer);
          request.timer = this.timeout(id, request.timeout);
        }
      }
      await this.onMessage(message);

      return;
    }
    const id = typeof message.id === 'number' ? message.id : undefined;
    const request = id === undefined ? undefined : this.pending.get(id);

    if (!request || id === undefined) { return; }
    clearTimeout(request.timer);
    this.pending.delete(id);
    const error = getRecord(message.error);

    if (error) {
      request.reject(classifyAgyRpcFailure(error));
    } else {
      request.resolve(getRecord(message.result) ?? {});
    }
  }

  private timeout (id: number, milliseconds: number): ReturnType<typeof setTimeout> {
    return setTimeout(() => {
      if (this.pending.has(id)) {
        this.fail(agyError('AGY_TIMEOUT', 'agy CLI stopped responding before the request completed.'));
      }
    }, milliseconds);
  }

  private fail (error: Error): void {
    this.failure ??= error;
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(this.failure);
    }
    this.pending.clear();
    void this.close();
  }

  request (method: string, params: Record<string, unknown>, timeout = 30_000): Promise<Record<string, unknown>> {
    if (this.failure || this.closed) {
      return Promise.reject(this.failure ?? agyError('AGY_CANCELLED', 'agy request was cancelled.'));
    }
    const id = ++this.nextId;
    const body = JSON.stringify({ jsonrpc: '2.0', id, method, params });

    this.budget.request(body);

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, timer: this.timeout(id, timeout), timeout, method });
      this.child.stdin.write(`${body}\n`);
    });
  }

  send (message: Record<string, unknown>): void {
    if (!this.closed) {
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
    }
  }

  setWaitingForReceipt (waiting: boolean): void {
    this.waitingForReceipt = waiting;
    for (const [id, request] of this.pending) {
      if (request.method !== 'session/prompt') { continue; }
      clearTimeout(request.timer);
      if (!waiting) { request.timer = this.timeout(id, request.timeout); }
    }
  }

  close (): Promise<void> {
    if (this.shutdown) { return this.shutdown; }
    this.closed = true;
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(this.failure ?? agyError('AGY_CANCELLED', 'agy request was cancelled.'));
    }
    this.pending.clear();
    const kill = (signal: NodeJS.Signals): void => {
      try {
        if (process.platform !== 'win32' && this.child.pid !== undefined) {
          process.kill(-this.child.pid, signal);
        } else {
          this.child.kill(signal);
        }
      } catch { /* The process may already have exited. */ }
    };

    this.shutdown = new Promise(resolve => {
      const force = setTimeout(() => { kill('SIGKILL'); resolve(); }, 1_000);

      force.unref();
      this.child.once('close', () => { clearTimeout(force); resolve(); });
      kill('SIGTERM');
      if (this.child.exitCode !== null || this.child.signalCode !== null) {
        clearTimeout(force);
        resolve();
      }
    });

    return this.shutdown;
  }
}
