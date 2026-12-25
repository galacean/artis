import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Router } from 'express';
import { WorkspaceError } from '@galacean/artis-workspace';
import { sendFile } from '@galacean/artis-workspace/node';
import { isDocumentPath as documentPath } from '@galacean/artis-app-protocol';
import type { CreateDocumentPreviewRequest } from '@galacean/artis-app-protocol';
import type { WorkspaceProjectHost } from '../workspaces/project-host.js';
import { DocumentPreviews } from '../workspaces/document-preview.js';
import { captureBridge, captureRenderer } from './document-capture.js';
import { HTTPError } from './errors.js';

export function createDocumentPreviewRouters(host: WorkspaceProjectHost): { files: Router; create: Router } {
  const previews = new DocumentPreviews();
  const files = Router();
  const create = Router();
  const prefix = '/v1/document-previews/:token/:snapshotId/files/{*file}';

  files.all(prefix, (request, response, next) => {
    void (async () => {
      // Never print a reusable capability in the generic HTTP error log.
      request.originalUrl = '/v1/document-previews/[grant]/[snapshot]/files/[file]';
      const filePath = Array.isArray(request.params.file) ? request.params.file.join('/') : String(request.params.file ?? '');
      const { grant, file } = previews.resolve(String(request.params.token), String(request.params.snapshotId), filePath);

      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) { throw new HTTPError(405, 'PREVIEW_READ_ONLY', 'Document previews are read-only.'); }
      const resource = host.resource(grant.snapshot.projectId, file.hash);

      response.setHeader('Access-Control-Allow-Origin', '*');
      response.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      response.setHeader('Access-Control-Allow-Headers', 'Range, If-None-Match');
      response.setHeader('Referrer-Policy', 'no-referrer');
      response.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
      const html = filePath === grant.snapshot.entry && /\.html?$/i.test(filePath) && resource.mediaType.startsWith('text/html');

      if (html) { response.vary('Sec-Fetch-Dest'); }

      if (request.method === 'OPTIONS') {
        response.status(204).end();

        return;
      }
      const source = grant.scope;
      const policy = `sandbox allow-scripts allow-popups allow-downloads; default-src 'none'; script-src 'unsafe-inline' ${source}; style-src 'unsafe-inline' ${source}; img-src data: blob: ${source}; font-src data: ${source}; media-src data: blob: ${source}; connect-src ${source}; worker-src blob: ${source}; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;

      // Only the iframe navigation gets the bridge. Read APIs, downloads and
      // relative assets keep their original bytes, hashes and range semantics.
      if (html && request.query.__artis_capture === 'v1') {
        await sendFile(request, response, captureRenderer, 'text/javascript', false, { contentSecurityPolicy: policy });

        return;
      }
      if (html && request.headers['sec-fetch-dest'] === 'iframe') {
        response.setHeader('Content-Security-Policy', policy);
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Content-Type', resource.mediaType);
        response.setHeader('Cache-Control', 'no-store');
        if (request.method === 'GET') {
          await pipeline(createReadStream(resource.path), response, { end: false });
        }
        response.end(captureBridge);

        return;
      }
      response.setHeader('ETag', `"${file.hash}"`);
      if (request.headers['if-none-match'] === `"${file.hash}"`) {
        response.status(304).end();

        return;
      }
      await sendFile(request, response, resource.path, resource.mediaType, false, { contentSecurityPolicy: policy, cacheControl: 'private, max-age=0, must-revalidate' });
    })().catch(error => next(error instanceof WorkspaceError ? new HTTPError(error.status, error.code, error.message) : error));
  });

  create.post('/v1/projects/:projectId/items/:itemId/document-preview', (request, response, next) => {
    void (async () => {
      const input = request.body as Partial<CreateDocumentPreviewRequest> | undefined;

      if (!input || !documentPath(input.entry) || typeof input.baseURL !== 'string' || !Array.isArray(input.files) || input.files.length > 1024 || !input.files.every(file => file && documentPath(file.path) && typeof file.hash === 'string' && /^[a-f0-9]{64}$/.test(file.hash))) { throw new HTTPError(400, 'PREVIEW_INVALID', 'Invalid document preview request.'); }
      const body = { entry: input.entry, baseURL: input.baseURL, files: input.files.map(file => ({ path: file.path, hash: file.hash })) };
      const snapshot = await host.documentSnapshot(String(request.params.projectId), String(request.params.itemId), body);

      response.json(previews.issue(snapshot, body));
    })().catch(error => next(error instanceof WorkspaceError ? new HTTPError(error.status, error.code, error.message) : error));
  });

  return { files, create };
}
