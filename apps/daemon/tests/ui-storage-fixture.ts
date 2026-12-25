import { PublishedViews } from '@galacean/artis-app-server/published-views';
import path from 'node:path';
import { afterEach } from 'vitest';
import { UIStorage } from '@galacean/artis-plugins/ui-design/server/storage';
import { AgentDatabase } from '@galacean/artis-app-server/storage/database';
import { WorkspaceObjectStore } from '@galacean/artis-app-server/workspaces/object-store';

const stores = new Map<string, UIStorage>();

afterEach(() => {
  for (const store of stores.values()) { store.database.close(); }
  stores.clear();
});

export async function uiStorage (directory: string): Promise<UIStorage> {
  const existing = stores.get(directory);

  if (existing) { return existing; }
  const database = new AgentDatabase(directory);

  await database.initialize();
  database.db.prepare("INSERT INTO projects(id,title,title_source,created_at,updated_at) VALUES('project-1','','default',0,0)").run();
  const objects = new WorkspaceObjectStore(path.join(directory, 'objects'));
  const store = new UIStorage(database, objects, new PublishedViews(database, objects));

  stores.set(directory, store);

  return store;
}
