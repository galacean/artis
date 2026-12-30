import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

// Synthetic pre-release layout. No user records or production credentials.
export async function createLegacyData(directory: string) {
  await mkdir(path.join(directory, 'projects'), { recursive: true });
  await writeFile(path.join(directory, 'projects', 'drawing.txt'), 'original drawing');
  await writeFile(path.join(directory, 'connect-id'), '11111111-1111-1111-1111-111111111111');
  const db = new DatabaseSync(path.join(directory, 'app.sqlite'));

  try {
    db.exec(`
      PRAGMA user_version = 2;
      CREATE TABLE projects(id,title,title_source,canvas_version,canvas_content_hash,canvas_saved_at,created_at,updated_at);
      CREATE TABLE workspace_canvas(project_id,state,version,hash,saved_at);
      CREATE TABLE code_projects(project_id,revision,epoch,files_json,items_json,hidden_json);
      CREATE TABLE code_checkpoints(id,project_id,name,snapshot_json,created_at);
      CREATE TABLE code_checkpoint_hashes(checkpoint_id,content_hash);
      INSERT INTO projects(id) VALUES('first');
    `);
  } finally { db.close(); }
}
