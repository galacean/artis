import { MCP_PATH } from '@galacean/artis-app-protocol';
import { PREVIEW_REFERENCE_PATTERN } from '@galacean/artis-app-protocol';
import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { ProtocolValidationError } from '@galacean/artis-agent-sdk/protocol';
import { ResourceDelivery } from '../runtimes/resource-delivery.js';
import { HTTPError } from './errors.js';
import { HostToolError } from '../runtimes/host-tool-registry.js';
import type { HostToolRegistry } from '../runtimes/host-tool-registry.js';
import type { RunService } from '../runs/run-service.js';
import { extractBearerToken } from '../security/tool-token-store.js';
import type { ToolTokenStore } from '../security/tool-token-store.js';

function isRecord (value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export type MCPRouterOptions = {
  toolTimeoutMs?: number;
  maxResultBytes?: number;
  readProjectImage?: (projectId: string, reference: string, runId: string) => Promise<{ bytes: Buffer; mimeType: string } | undefined>;
};

export function createMCPRouter (registry: HostToolRegistry, tokens: ToolTokenStore, runs: RunService, options: MCPRouterOptions = {}): Router {
  const router = Router();
  const active = new Map<string, AbortController>();

  const awaitWithAbort = (promise: Promise<unknown>, signal: AbortSignal): Promise<unknown> => new Promise((resolve, reject) => {
    const abort = (): void => reject(new HTTPError(499, 'MCP_TOOL_CANCELED', 'The MCP tool call was canceled or timed out.'));

    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) {
      abort();
    }
    void promise.then(value => {
      signal.removeEventListener('abort', abort);
      resolve(value);
    }).catch(error => {
      signal.removeEventListener('abort', abort);
      reject(error instanceof Error ? error : new Error(String(error)));
    });
  });

  router.post(MCP_PATH, async (request: Request, response: Response, next: NextFunction) => {
    try {
      if (!isRecord(request.body) || request.body.jsonrpc !== '2.0' || typeof request.body.method !== 'string') {
        throw new HTTPError(400, 'INVALID_MCP_REQUEST', 'MCP requests must be JSON-RPC 2.0 objects.');
      }

      const body = request.body;
      const id = body.id;

      if (body.method === 'initialize') {
        response.json({
          jsonrpc: '2.0', id,
          result: {
            protocolVersion: '2025-03-26',
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'artis-daemon', version: '1.0.0' },
          },
        });

        return;
      }

      if (body.method === 'ping') {
        response.json({ jsonrpc: '2.0', id, result: {} });

        return;
      }

      if (body.method === 'notifications/initialized') {
        response.status(202).end();

        return;
      }

      const token = extractBearerToken(request.header('authorization'));
      const grant = tokens.validateAny(token);

      if (!grant) {
        throw new HTTPError(403, 'TOOL_TOKEN_INVALID', 'A valid run-scoped tool token is required.');
      }

      await runs.assertToolRunActive(grant.runId, grant.projectId);
      const context = {
        runId: grant.runId,
        projectId: grant.projectId,
        ...(grant.conversationId ? { conversationId: grant.conversationId } : {}),
        scopes: grant.scopes,
      };

      if (body.method === 'notifications/cancelled') {
        const params = isRecord(body.params) ? body.params : {};
        const requestId = params.requestId;

        if (typeof requestId === 'string' || typeof requestId === 'number') {
          active.get(`${grant.runId}:${String(requestId)}`)?.abort();
        }
        response.status(202).end();

        return;
      }

      if (body.method === 'tools/list') {
        response.json({
          jsonrpc: '2.0',
          id,
          result: { tools: registry.list(context).map(tool => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema })) },
        });

        return;
      }

      if (body.method !== 'tools/call') {
        throw new HTTPError(404, 'MCP_METHOD_NOT_FOUND', `Unsupported MCP method '${String(body.method)}'.`);
      }

      const params = isRecord(body.params) ? body.params : {};
      const name = typeof params.name === 'string' ? params.name : undefined;

      if (!name) {
        throw new HTTPError(400, 'INVALID_MCP_REQUEST', 'tools/call requires a tool name.');
      }

      const tool = registry.get(name);

      if (!tool) {
        throw new HTTPError(404, 'MCP_TOOL_NOT_FOUND', `Host tool '${name}' is not registered.`);
      }
      if (!tool.requiredScopes.every(scope => grant.scopes.includes(scope))) {
        throw new HTTPError(403, 'TOOL_TOKEN_INVALID', `Host tool '${name}' is not authorized by this run grant.`);
      }

      const controller = new AbortController();
      const executionId = typeof id === 'string' || typeof id === 'number' ? `${grant.runId}:${String(id)}` : undefined;

      if (executionId) {
        active.set(executionId, controller);
      }

      const abort = (): void => controller.abort();
      const timeout = setTimeout(abort, options.toolTimeoutMs ?? tool.timeoutMs ?? 30_000);

      request.once('aborted', abort);
      response.once('close', abort);

      let result: unknown;

      try {
        result = await awaitWithAbort(registry.execute({
          ...context,
          toolToken: token,
          signal: controller.signal,
          ...(typeof id === 'string' || typeof id === 'number' ? { toolCallId: String(id) } : {}),
        }, name, params.arguments ?? {}), controller.signal);
      } catch (error) {
        if (error instanceof ProtocolValidationError) {
          response.json({ jsonrpc: '2.0', id, result: {
            content: [{ type: 'text', text: JSON.stringify({ code: 'INVALID_PROTOCOL_PAYLOAD', message: error.message }) }],
            isError: true,
          } });

          return;
        }
        if (error instanceof HostToolError) {
          throw new HTTPError(error.status, error.code, error.message);
        }
        throw error;
      } finally {
        if (executionId) {
          active.delete(executionId);
        }
        clearTimeout(timeout);
        request.off('aborted', abort);
        response.off('close', abort);
      }

      const assetPath = name === 'canvas_render' && isRecord(result) && typeof result.assetPath === 'string' && PREVIEW_REFERENCE_PATTERN.test(result.assetPath)
        ? result.assetPath
        : undefined;
      const image = assetPath && options.readProjectImage
        ? await options.readProjectImage(grant.projectId, assetPath, grant.runId)
        : undefined;

      const delivered = image?.mimeType === 'image/png' && image.bytes.length <= 8_000_000;
      const render = name === 'canvas_render' && isRecord(result) ? result : undefined;
      const payload = result instanceof ResourceDelivery ? result.modelResult() : render ? {
        ...render, visualInputAttached: delivered,
        ...(!delivered ? { errorCode: typeof render.errorCode === 'string' ? render.errorCode : 'RENDER_ASSET_UNAVAILABLE' } : {}),
      } : result;
      const resultText = JSON.stringify(payload);

      if (resultText === undefined) { throw new HTTPError(500, 'MCP_TOOL_RESULT_INVALID', 'The MCP tool returned an unserializable result.'); }
      if (Buffer.byteLength(resultText, 'utf8') > (options.maxResultBytes ?? 128 * 1024)) { throw new HTTPError(413, 'MCP_TOOL_RESULT_TOO_LARGE', 'The MCP tool result exceeded the supported response size.'); }
      const content: Record<string, unknown>[] = [{ type: 'text', text: resultText }];

      if (result instanceof ResourceDelivery && result.image) {
        content.push({ type: 'image', data: result.image.bytes.toString('base64'), mimeType: result.image.mimeType });
      }
      if (delivered && image) {
        content.push({ type: 'image', data: image.bytes.toString('base64'), mimeType: image.mimeType });
      }
      const isError = render !== undefined && !delivered || isRecord(payload) && typeof payload.errorCode === 'string';

      response.json({ jsonrpc: '2.0', id, result: { content, isError } });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
