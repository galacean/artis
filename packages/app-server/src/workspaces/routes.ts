import { Router, raw } from 'express';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { WorkspaceClient } from '@galacean/artis-workspace/client';
import { WorkspaceError } from '@galacean/artis-workspace';
import { sendFile } from '@galacean/artis-workspace/node';
import { HTTPError } from '../http/errors.js';
import type { WorkspaceProjectHost } from './project-host.js';
export function createCodeWorkspaceRouter(host: WorkspaceProjectHost): Router {
  const router = Router();
  const prefix = '/v1/projects/:projectId/code-workspaces/:conversationId';
  const payload = (request: import('express').Request): Record<string, unknown> => {
    const value: unknown = request.body;

    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  };
  const wrap = (operation: (request: import('express').Request, response: import('express').Response) => Promise<void>): import('express').RequestHandler => (request, response, next) => {
    void operation(request, response).catch(error => next(error instanceof WorkspaceError ? new HTTPError(error.status, error.code, error.message) : error));
  };

  router.post(prefix, wrap(async (request, response) => {
    const workspace = await host.open(String(request.params.projectId), String(request.params.conversationId), typeof payload(request).provider === 'string' ? payload(request).provider as string : undefined);

    // Internal runtime addresses and control credentials never cross the App boundary.
    response.json({ workspace, connection: { baseUrl: `/v1/projects/${encodeURIComponent(workspace.projectId)}/code-workspaces/${encodeURIComponent(workspace.conversationId)}/runtime`, token: '', ...(host.connection(workspace.projectId,workspace.conversationId).connection.pollIntervalMs ? { pollIntervalMs: host.connection(workspace.projectId,workspace.conversationId).connection.pollIntervalMs } : {}) } });
  }));
  router.use(['/runtime', '/check', '/accept', '/pull'].map(route => prefix + route), async (request, response, next) => {
    try {
      const release = await host.acquireRuntime(String(request.params.projectId), String(request.params.conversationId));

      if (response.destroyed) {
 release();

 return;
}
      response.once('close', release);
      next();
    } catch (error) {
      next(error instanceof WorkspaceError ? new HTTPError(error.status, error.code, error.message) : error);
    }
  });
  router.all(prefix + '/runtime/{*path}', raw({ type: 'application/octet-stream', limit: '512mb' }), wrap(async (request, response) => {
    const { connection } = host.connection(String(request.params.projectId), String(request.params.conversationId));
    const route = request.originalUrl.slice(request.originalUrl.indexOf('/runtime/') + '/runtime'.length);
    const resourceOnly = response.locals.artisResourceOnly === true;
    const upstreamURL = new URL(connection.baseUrl.replace(/\/$/, '') + route);
    const headers = new Headers(connection.headers);

    if (resourceOnly) {
      if (!connection.resourceToken) { throw new HTTPError(403, 'RESOURCE_ACCESS_UNAVAILABLE', 'Workspace resource access is unavailable.'); }
      upstreamURL.searchParams.set('access', connection.resourceToken);
      headers.delete('Authorization');
      headers.delete('X-Artis-Workspace-Token');
    } else {
      headers.set('Authorization', `Bearer ${connection.token}`);
      headers.set('X-Artis-Workspace-Token', connection.token);
    }
    headers.set('Content-Type', request.headers['content-type'] ?? 'application/json');
    for (const name of ['x-expected-hash', 'x-content-sha256', 'range', 'if-none-match']) {
      const value = request.headers[name];

      if (value !== undefined) { headers.set(name, String(value)); }
    }
    const abort = new AbortController();

    response.once('close', () => abort.abort());
    const body = ['GET', 'HEAD'].includes(request.method) ? undefined : Buffer.isBuffer(request.body) ? request.body : JSON.stringify(request.body);
    const upstream = await fetch(upstreamURL, {
      method: request.method,
      headers,
      body: body as BodyInit | undefined, signal: abort.signal,
    });

    response.status(upstream.status);
    for (const name of ['content-type', 'cache-control', 'etag', 'content-disposition', 'content-range', 'accept-ranges']) {
      const value = upstream.headers.get(name);

      if (value) { response.setHeader(name, value); }
    }
    if (!upstream.body) {
      response.end();

      return;
    }
    const stream = Readable.fromWeb(upstream.body as import('node:stream/web').ReadableStream);

    stream.on('error', error => { if (!response.destroyed) { response.destroy(error); } });
    stream.pipe(response);
  }));
  router.get(prefix, wrap(async (request, response) => { response.json(await host.state(String(request.params.projectId), String(request.params.conversationId))); }));
  router.post(prefix + '/check', wrap(async (request, response) => {
    response.json(await new WorkspaceClient(host.connection(String(request.params.projectId), String(request.params.conversationId)).connection).check());
  }));
  router.post(prefix + '/accept', wrap(async (request, response) => {
    response.json(await host.accept(String(request.params.projectId), String(request.params.conversationId), typeof payload(request).submissionId === 'string' ? payload(request).submissionId as string : `submission-${randomUUID()}`));
  }));
  router.post(prefix + '/pull', wrap(async (request, response) => { await host.synchronize(String(request.params.projectId), String(request.params.conversationId)); response.json({ status: 'synchronized' }); }));
  router.get('/v1/projects/:projectId/resources/:hash', wrap(async (request, response) => {
    const resource = host.resource(String(request.params.projectId), String(request.params.hash));

    if (request.query.download === '1') {
      response.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(String(request.query.name ?? 'download').replace(/[\r\n/\\]/g, '_'))}`);
    }
    await sendFile(request, response, resource.path, resource.mediaType);
  }));
  router.post('/v1/projects/:projectId/works/:workId/present', wrap(async (request, response) => { await host.presentWork(String(request.params.projectId), String(request.params.workId)); response.json({ status: 'presented' }); }));
  router.get('/v1/projects/:projectId/items/:itemId/document', wrap(async (request, response) => {
    response.json(await host.document(String(request.params.projectId), String(request.params.itemId)));
  }));
  router.get('/v1/projects/:projectId/items/:itemId/document/sources', wrap(async (request, response) => {
    response.json(await host.documentSources(String(request.params.projectId), String(request.params.itemId)));
  }));
  router.post('/v1/projects/:projectId/items/:itemId/document/edits', wrap(async (request, response) => {
    response.json(await host.editDocument(String(request.params.projectId), String(request.params.itemId), payload(request) as unknown as import('@galacean/artis-app-protocol').DocumentEditRequest));
  }));
  const checkpoints = '/v1/projects/:projectId/code-checkpoints';

  router.get(checkpoints, wrap(async (request, response) => { response.json(await host.checkpoints(String(request.params.projectId))); }));
  router.post(checkpoints, wrap(async (request, response) => { response.json(await host.checkpoint(String(request.params.projectId), payload(request).name)); }));
  router.patch(checkpoints + '/:checkpointId', wrap(async (request, response) => {
    response.json(host.renameCheckpoint(String(request.params.projectId), String(request.params.checkpointId), payload(request).name));
  }));
  router.delete(checkpoints + '/:checkpointId', wrap(async (request, response) => {
    host.deleteCheckpoint(String(request.params.projectId), String(request.params.checkpointId));
    response.json({ status: 'deleted' });
  }));
  router.post(checkpoints + '/:checkpointId/restore', wrap(async (request, response) => {
    response.json({ status: await host.restore(String(request.params.projectId), String(request.params.checkpointId)) });
  }));

  return router;
}
