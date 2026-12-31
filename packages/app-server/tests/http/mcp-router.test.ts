import type { Server } from 'node:http';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMCPRouter } from '../../src/http/mcp-router.js';
import { HostToolRegistry } from '../../src/runtimes/host-tool-registry.js';
import type { RunService } from '../../src/runs/run-service.js';
import { ToolTokenStore } from '../../src/security/tool-token-store.js';

let server: Server | undefined;

afterEach(async () => {
  if (server) {
    await new Promise<void>(resolve => server?.close(() => resolve()));
    server = undefined;
  }
});

async function startApp (options: {
  toolName?: string;
  toolTimeoutMs?: number;
  maxResultBytes?: number;
  readProjectImage?: (projectId: string, reference: string) => Promise<{ bytes: Buffer; mimeType: string } | undefined>;
  executeDelayMs?: number;
  execute?: (context: { runId: string; signal?: AbortSignal }) => Promise<unknown>;
} = {}) {
  const registry = new HostToolRegistry();
  const tokens = new ToolTokenStore();
  const runs = { assertToolRunActive: vi.fn(async () => undefined) } as unknown as RunService;

  registry.register({
    name: options.toolName ?? 'canvas_inspect',
    domain: 'canvas',
    requiredScopes: ['canvas:inspect'],
    sideEffectLevel: 'read',
    inputSchema: { type: 'object', additionalProperties: false },
    description: 'Inspect the canvas.',
    isAvailable: () => true,
    execute: async context => {
      if (options.execute) {
        return options.execute(context);
      }
      if (options.executeDelayMs) {
        await new Promise(resolve => setTimeout(resolve, options.executeDelayMs));
      }

      return { elements: [] };
    },
  });
  const app = express();

  app.use(express.json());
  app.use(createMCPRouter(registry, tokens, runs, options));
  app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
    const httpError = error as { statusCode?: number };

    response.status(httpError.statusCode ?? 500).json({ error: httpError });
  });
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server?.once('listening', resolve));
  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Test MCP server did not bind.');
  }

  return { url: `http://127.0.0.1:${address.port}/v1/mcp`, tokens, runs };
}

describe('App Service HTTP MCP', () => {
  it('returns an export failure as an MCP tool error so the Agent can refresh and retry', async () => {
    const { url, tokens } = await startApp({ toolName: 'canvas_export', execute: async () => ({ errorCode: 'CANVAS_STALE' }) });
    const { token } = tokens.mint('run-export', 'project-1');
    const response = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'canvas_export', arguments: {} } }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.result.isError).toBe(true);
    expect(JSON.parse(body.result.content[0].text)).toEqual({ errorCode: 'CANVAS_STALE' });
  });

  it.each([true, false])('reports Canvas image delivery truthfully without ending the Run (imageAvailable=%s)', async available => {
    const { url, tokens } = await startApp({
      toolName: 'canvas_render',
      execute: async () => ({ assetPath: `artis-preview:${'a'.repeat(64)}` }),
      readProjectImage: async () => available ? { bytes: Buffer.from('png'), mimeType: 'image/png' } : undefined,
    });
    const grant = tokens.mint('run-image', 'project-1');
    const response = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'canvas_render', arguments: {} } }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.result.isError).toBe(!available);
    expect(JSON.parse(body.result.content[0].text).visualInputAttached).toBe(available);
    expect(body.result.content.some((item: { type: string }) => item.type === 'image')).toBe(available);
    if (!available) { expect(JSON.parse(body.result.content[0].text).errorCode).toBe('RENDER_ASSET_UNAVAILABLE'); }
  });

  it('initializes and lists/calls only tools available to the run grant', async () => {
    const { url, tokens } = await startApp();
    const grant = tokens.mint('run-1', 'project-1', 15_000, 'conversation-1');

    const initialize = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
    });

    expect(await initialize.json()).toMatchObject({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-03-26' } });

    const listed = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
    });

    expect(await listed.json()).toMatchObject({ result: { tools: [{ name: 'canvas_inspect' }] } });

    const called = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'canvas_inspect', arguments: {} } }),
    });

    expect(await called.json()).toMatchObject({ result: { isError: false, content: [{ type: 'text', text: '{"elements":[]}' }] } });
    const unknown = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'unknown_read', arguments: {} } }),
    });

    expect(unknown.status).toBe(404);
  });

  it('rejects MCP discovery and calls after the run token is revoked', async () => {
    const { url, tokens } = await startApp();
    const grant = tokens.mint('run-revoked', 'project-1', 15_000, 'conversation-1');

    tokens.revokeRun('run-revoked');

    const listed = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'tools/list' }),
    });
    const called = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'canvas_inspect', arguments: {} } }),
    });

    expect(listed.status).toBe(401);
    expect(called.status).toBe(401);
  });

  it('handles ping and initialized notifications before tool authorization', async () => {
    const { url } = await startApp();

    const ping = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'ping' }),
    });
    const initialized = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    });

    expect(ping.status).toBe(200);
    expect(await ping.json()).toMatchObject({ jsonrpc: '2.0', id: 10, result: {} });
    expect(initialized.status).toBe(202);
  });

  it('rejects a tool immediately after the run scopes are reduced', async () => {
    const { url, tokens } = await startApp();
    const grant = tokens.mint('run-restricted', 'project-1', 15_000, 'conversation-1');

    tokens.restrictRun('run-restricted', []);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'canvas_inspect', arguments: {} } }),
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: 'TOOL_SCOPE_DENIED' } });
  });

  it('cancels an active tool call by JSON-RPC request id', async () => {
    const { url, tokens } = await startApp({ toolTimeoutMs: 2_000, executeDelayMs: 50 });
    const grant = tokens.mint('run-cancelled', 'project-1', 15_000, 'conversation-1');

    const call = fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'canvas_inspect', arguments: {} } }),
    });

    await new Promise(resolve => setTimeout(resolve, 5));
    const cancelled = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 11 } }),
    });
    const response = await call;

    expect(cancelled.status).toBe(202);
    expect(response.status).toBe(499);
  });

  it('cancels a tool call after the configured timeout', async () => {
    const { url, tokens } = await startApp({ toolTimeoutMs: 10, executeDelayMs: 50 });
    const grant = tokens.mint('run-timeout', 'project-1', 15_000, 'conversation-1');

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'canvas_inspect', arguments: {} } }),
    });

    expect(response.status).toBe(499);
  });

  it('rejects tool results above the configured response size', async () => {
    const { url, tokens } = await startApp({ maxResultBytes: 4 });
    const grant = tokens.mint('run-large-result', 'project-1', 15_000, 'conversation-1');

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'canvas_inspect', arguments: {} } }),
    });

    expect(response.status).toBe(413);
  });

  it('attaches a canvas render PNG as MCP image content', async () => {
    const png = Buffer.from('png-bytes');
    const { url, tokens } = await startApp({
      toolName: 'canvas_render',
      readProjectImage: async (projectId, reference) => {
        expect(projectId).toBe('project-1');
        expect(reference).toBe(`artis-preview:${'a'.repeat(64)}`);

        return { bytes: png, mimeType: 'image/png' };
      },
      execute: async () => ({ assetPath: `artis-preview:${'a'.repeat(64)}` }),
    });
    const grant = tokens.mint('run-render', 'project-1', 15_000, 'conversation-1');

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'canvas_render', arguments: {} } }),
    });
    const body = await response.json();

    expect(body.result.content).toEqual([
      { type: 'text', text: JSON.stringify({ assetPath: `artis-preview:${'a'.repeat(64)}`, visualInputAttached: true }) },
      { type: 'image', data: png.toString('base64'), mimeType: 'image/png' },
    ]);
  });

  it.each(['tools/list', 'tools/call'])('rejects %s without a valid run token', async method => {
    const { url } = await startApp();

    for (const authorization of [undefined, 'Bearer invalid']) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) },
        body: JSON.stringify({ jsonrpc: '2.0', id: 4, method, params: { name: 'canvas_inspect', arguments: {} } }),
      });

      expect(response.status).toBe(401);
    }
  });

  it('isolates in-flight tool cancellation by runId so another run cannot cancel a colliding requestId', async () => {
    let releaseRunA!: () => void;
    let runASignalAborted = false;
    const { url, tokens } = await startApp({
      toolTimeoutMs: 5_000,
      execute: async (context: { runId: string; signal?: AbortSignal }) => {
        if (context.runId === 'run-a') {
          await new Promise<void>(resolve => {
            context.signal?.addEventListener('abort', () => {
              runASignalAborted = true;
              resolve();
            }, { once: true });
            releaseRunA = resolve;
          });
        }

        return { runId: context.runId, ok: true };
      },
    });
    const grantA = tokens.mint('run-a', 'project-1', 15_000, 'conversation-1');
    const grantB = tokens.mint('run-b', 'project-1', 15_000, 'conversation-2');

    const callA = fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grantA.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'canvas_inspect', arguments: {} } }),
    });

    await new Promise(resolve => setTimeout(resolve, 20));
    const cancelFromB = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grantB.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } }),
    });

    expect(cancelFromB.status).toBe(202);
    expect(runASignalAborted).toBe(false);
    releaseRunA();
    const responseA = await callA;

    expect(responseA.status).toBe(200);
  });

  it('returns 409 HOST_TOOL_UNAVAILABLE when a registered tool is unavailable for the run', async () => {
    const registry = new HostToolRegistry();
    const tokens = new ToolTokenStore();
    const runs = { assertToolRunActive: vi.fn(async () => undefined) } as unknown as RunService;

    registry.register({
      name: 'media_generate',
      domain: 'media',
      requiredScopes: ['media:generate'],
      sideEffectLevel: 'paid_async',
      inputSchema: { type: 'object', additionalProperties: false },
      description: 'Generate media.',
      isAvailable: () => false,
      execute: vi.fn(async () => ({ ok: true })),
    });
    const app = express();

    app.use(express.json());
    app.use(createMCPRouter(registry, tokens, runs));
    app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
      const httpError = error as { statusCode?: number; code?: string };

      response.status(httpError.statusCode ?? 500).json({ code: httpError.code });
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server?.once('listening', resolve));
    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Test MCP server did not bind.');
    }

    const grant = tokens.mint('run-1', 'project-1', 15_000, 'conversation-1', ['media:generate']);
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${grant.token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'media_generate', arguments: {} } }),
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: 'HOST_TOOL_UNAVAILABLE' });
  });
});
