import { Router } from 'express';
import type { PublishedView } from '@galacean/artis-app-protocol';
import type { AgentDatabase } from './storage/database.js';
import type { WorkspaceObjectStore } from './workspaces/object-store.js';
import { HTTPError } from './http/errors.js';

/** The caller records a view inside the transaction that commits its action receipt. */
export class PublishedViews {
  readonly router: Router = Router();

  constructor(private readonly database: AgentDatabase, objects: WorkspaceObjectStore) {
    database.db.exec(`CREATE TABLE IF NOT EXISTS published_views(
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      id TEXT NOT NULL, revision INTEGER NOT NULL, manifest TEXT NOT NULL,
      PRIMARY KEY(project_id,id,revision))`);
    this.router.get('/v1/projects/:projectId/views/:id/revisions/:revision', async (req, res) => {
      const { projectId, id, revision } = req.params;

      if (!/^[1-9]\d*$/.test(revision)) { throw new HTTPError(400, 'INVALID_REVISION', 'Invalid revision.'); }
      const row = database.db.prepare('SELECT manifest FROM published_views WHERE project_id=? AND id=? AND revision=?').get(projectId, id, Number(revision)) as { manifest: string } | undefined;

      if (!row) { throw new HTTPError(404, 'VIEW_NOT_FOUND', 'Published view not found.'); }
      const view = JSON.parse(row.manifest) as PublishedView;

      if (req.query.contentHash !== undefined && req.query.contentHash !== view.contentHash) { throw new HTTPError(409, 'VIEW_CHANGED', 'Published content does not match.'); }
      if (req.query.file !== undefined) {
        const file = view.files.find(item => item.path === req.query.file);

        if (!file) { throw new HTTPError(404, 'FILE_NOT_FOUND', 'File not found.'); }
        res.type('application/octet-stream').attachment(file.path.split('/').pop()).send(await objects.read(file.hash));

        return;
      }
      res.json(view);
    });
  }

  publish(projectId: string, view: PublishedView) {
    if (!view.files.some(file => file.path === view.entry) || !Number.isSafeInteger(view.revision) || view.revision < 1 ||
        view.files.some(file => !/^[a-f0-9]{64}$/.test(file.hash) || file.path.split('/').some(part => !part || part === '..' || part === '.'))) {
      throw new HTTPError(400, 'INVALID_VIEW', 'Invalid published view.');
    }
    this.database.db.prepare('INSERT INTO published_views VALUES(?,?,?,?)').run(projectId, view.id, view.revision, JSON.stringify(view));
  }
}
