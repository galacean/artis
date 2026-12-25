import { describe, expect, it, vi } from 'vitest';
import {
  CodexAppServerJsonRpcError,
  CodexAppServerProtocolError,
  probeCodexAppServer,
  routeJsonRpcResponse,
} from '../src/runtimes/codex/probe.js';
import type { JsonRpcPendingRequest, JsonRpcTransport } from '../src/runtimes/codex/probe.js';

class FakeTransport implements JsonRpcTransport {
  readonly requests: { method: string; params?: unknown }[] = [];
  closed = false;

  constructor (private readonly responder: (method: string, params?: unknown) => unknown) {}

  async request (method: string, params?: unknown): Promise<unknown> {
    this.requests.push({ method, params });

    return await this.responder(method, params);
  }

  close (): void {
    this.closed = true;
  }
}

describe('Codex app-server no-model probe', () => {
  it('stops after a successful ephemeral thread in readiness mode', async () => {
    const transport = new FakeTransport(() => ({}));

    await expect(probeCodexAppServer({ transport, mode: 'readiness' })).resolves.toMatchObject({ ok: true });
    expect(transport.requests.map(request => request.method)).toEqual(['initialize', 'thread/start']);
    expect(transport.closed).toBe(true);
  });

  it('initializes and probes thread start, resume miss, interrupt, skills, compaction, and dynamic tools', async () => {
    const transport = new FakeTransport((method, params) => {
      if (method === 'initialize') {return { codexHome: '/tmp/codex', platformFamily: 'unix', platformOs: 'macos', userAgent: 'codex' };}
      if (method === 'thread/start') {return { thread: { id: 'thread-p2' } };}
      if (method === 'thread/resume') {throw new CodexAppServerJsonRpcError(-32000, 'Thread not found');}
      if (method === 'turn/interrupt') {return {};}
      if (method === 'skills/list') {return { data: [] };}
      if (method === 'thread/compact/start') {return {};}
      throw new Error(`unexpected method: ${method}`);
    });

    const result = await probeCodexAppServer({ transport, timeoutMs: 50 });

    expect(result).toMatchObject({
      ok: true,
      initialize: { status: 'ok' },
      threadStart: { status: 'ok' },
      threadResume: { status: 'miss' },
      interrupt: { status: 'ok' },
      skills: { status: 'ok' },
      compaction: { status: 'unknown' },
      dynamicTools: { supported: true },
      threadId: 'thread-p2',
    });
    expect(transport.requests.map(request => request.method)).toEqual([
      'initialize',
      'thread/start',
      'thread/resume',
      'turn/interrupt',
      'skills/list',
    ]);
    expect(transport.closed).toBe(true);
    expect(transport.requests.find(request => request.method === 'thread/start')?.params).toMatchObject({ ephemeral: true, dynamicTools: [] });
  });

  it('detects resume miss and interrupt method support independently', async () => {
    const transport = new FakeTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-p2' } };}
      if (method === 'thread/resume') {throw new CodexAppServerJsonRpcError(-32601, 'thread/resume not found');}
      if (method === 'turn/interrupt') {throw new CodexAppServerJsonRpcError(-32601, 'turn/interrupt not found');}
      if (method === 'skills/list') {throw new CodexAppServerJsonRpcError(-32601, 'skills/list not found');}
      if (method === 'thread/compact/start') {throw new CodexAppServerJsonRpcError(-32601, 'thread/compact/start not found');}
      throw new Error(`unexpected method: ${method}`);
    });

    const result = await probeCodexAppServer({ transport });

    expect(result.threadResume.status).toBe('miss');
    expect(result.interrupt.status).toBe('unsupported');
    expect(result.skills.status).toBe('unsupported');
    expect(result.compaction.status).toBe('unknown');
  });

  it('routes out-of-order JSON-RPC responses to the original request ID', () => {
    const resolve2 = vi.fn();
    const resolve1 = vi.fn();
    const reject = vi.fn();
    const pending = new Map<number, JsonRpcPendingRequest>([
      [1, { resolve: resolve1, reject, timeout: setTimeout(() => {}, 1000) }],
      [2, { resolve: resolve2, reject, timeout: setTimeout(() => {}, 1000) }],
    ]);

    expect(routeJsonRpcResponse({ id: 2, jsonrpc: '2.0', result: { value: 'second' } }, pending)).toBe(true);
    expect(routeJsonRpcResponse({ id: 1, jsonrpc: '2.0', result: { value: 'first' } }, pending)).toBe(true);
    expect(resolve2).toHaveBeenCalledWith({ value: 'second' });
    expect(resolve1).toHaveBeenCalledWith({ value: 'first' });
    expect(pending.size).toBe(0);
  });

  it('reports truncated JSON-RPC output and always closes the transport', async () => {
    const transport = new FakeTransport(method => {
      if (method === 'initialize') {throw new CodexAppServerProtocolError('TRUNCATED_JSON', 'Truncated JSON-RPC frame');}
      throw new Error(`unexpected method: ${method}`);
    });

    const result = await probeCodexAppServer({ transport });

    expect(result.initialize.status).toBe('truncated');
    expect(transport.closed).toBe(true);
  });

  it('cleans up after no-response timeout and process exit', async () => {
    const timeoutTransport = new FakeTransport(method => {
      if (method === 'initialize') {throw new CodexAppServerProtocolError('NO_RESPONSE', 'No JSON-RPC response within 10 ms');}
      throw new Error(`unexpected method: ${method}`);
    });
    const timeoutResult = await probeCodexAppServer({ transport: timeoutTransport, timeoutMs: 10 });

    expect(timeoutResult.initialize.status).toBe('timeout');
    expect(timeoutTransport.closed).toBe(true);

    const exitTransport = new FakeTransport(method => {
      if (method === 'initialize') {throw new CodexAppServerProtocolError('PROCESS_EXIT', 'app-server exited');}
      throw new Error(`unexpected method: ${method}`);
    });
    const exitResult = await probeCodexAppServer({ transport: exitTransport });

    expect(exitResult.initialize.status).toBe('process-exited');
    expect(exitTransport.closed).toBe(true);
  });

  it('does not send turn/start or write run-scoped credentials to the probe environment', async () => {
    const transport = new FakeTransport(method => {
      if (method === 'initialize') {return {};}
      if (method === 'thread/start') {return { thread: { id: 'thread-p2' } };}
      if (method === 'thread/resume') {throw new CodexAppServerJsonRpcError(-32000, 'Thread not found');}
      if (method === 'turn/interrupt') {return {};}
      if (method === 'skills/list') {return { data: [] };}
      throw new Error(`unexpected method: ${method}`);
    });

    await probeCodexAppServer({
      transport,
      environment: { PATH: process.env.PATH, ARTIS_RUN_ID: 'must-not-be-written', ARTIS_TOOL_TOKEN: 'must-not-be-used' },
    });

    expect(transport.requests.some(request => request.method === 'turn/start')).toBe(false);
  });
});
