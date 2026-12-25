import { Router } from 'express';
import { MAX_PROJECT_FILE_BYTES, isProjectFileName } from '@galacean/artis-app-protocol';
import { workspaceMediaTypes } from '@galacean/artis-workspace';
import { WorkspaceError } from '@galacean/artis-workspace';
import type { WorkspaceProjectHost } from '../workspaces/project-host.js';
import type { ProjectStore } from '../storage/project-store.js';
import { HTTPError } from './errors.js';

/** MIME selects a reader, never grants execution or means the contents were parsed. */
function fileType(name: string, head: Buffer): string {
  const extension = name.split('.').at(-1)?.toLowerCase() ?? '';
  const type = workspaceMediaTypes[extension] ?? 'application/octet-stream';
  const starts = (magic: number[]) => head.subarray(0, magic.length).equals(Buffer.from(magic));

  if (starts([0x89, 0x50, 0x4e, 0x47])) { return 'image/png'; }
  if (starts([0xff, 0xd8, 0xff])) { return 'image/jpeg'; }
  if (head.subarray(0, 5).toString() === '%PDF-') { return 'application/pdf'; }
  if (head.subarray(0, 4).toString() === 'glTF') { return 'model/gltf-binary'; }
  if (type === 'application/pdf' || type === 'model/gltf-binary') { return 'application/octet-stream'; }
  if (['docx', 'xlsx', 'pptx', 'zip', 'odt', 'ods', 'odp'].includes(extension) && !starts([0x50, 0x4b])) { return 'application/octet-stream'; }

  return type;
}

export function createProjectFileRouter(host: WorkspaceProjectHost, projects: ProjectStore): Router {
  const router = Router();

  router.post('/v1/projects/:projectId/files', (request, response, next) => {
    void (async () => {
      const projectId = String(request.params.projectId);

      if (!projects.get(projectId)) { throw new HTTPError(404, 'PROJECT_NOT_FOUND', 'Project not found.'); }
      if (!request.is('application/octet-stream')) { throw new HTTPError(415, 'UNSUPPORTED_MEDIA_TYPE', 'File upload requires a binary body.'); }
      const name = request.query.name;

      if (!isProjectFileName(name)) {
        throw new HTTPError(400, 'INVALID_FILE_NAME', 'Invalid file name.');
      }
      if (Number(request.headers['content-length']) > MAX_PROJECT_FILE_BYTES) { throw new HTTPError(413, 'FILE_TOO_LARGE', 'File exceeds the 100 MiB limit.'); }
      const object = await host.objects.ingest(request, MAX_PROJECT_FILE_BYTES);
      const asset = await host.registerResource(projectId, object.hash, object.size, fileType(name, object.head), name.normalize('NFC'), 'file-upload');

      response.status(201).json({ protocolVersion: 1, asset });
    })().catch(error => next(error instanceof RangeError ? new HTTPError(413, 'FILE_TOO_LARGE', error.message)
      : error instanceof WorkspaceError ? new HTTPError(error.status, error.code, error.message) : error));
  });

  return router;
}
