import type { AgentDatabase } from '../storage/database.js';
import { HTTPError } from '../http/errors.js';
import { language } from './importer.js';
import type { ExampleImporter } from './importer.js';

type Setup = { locale: string; pending: string | null };

/** One frozen list of initial IDs per data directory. User imports never modify this list. */
export class ExampleLibrary {
  private running?: Promise<void>;
  private retryAt = 0;
  private finished = false;
  private closed = false;

  constructor(private readonly database: AgentDatabase, private readonly importer: ExampleImporter) {
    database.db.exec(`
      CREATE TABLE IF NOT EXISTS example_setup (
        id INTEGER PRIMARY KEY CHECK (id=1), locale TEXT NOT NULL, pending TEXT
      );
      DELETE FROM projects WHERE id IN (SELECT project_id FROM importing_projects);
    `);
  }

  async list(locale?: string) {
    const entries = await this.importer.source.catalog();
    const lang = language(locale);

    return entries.map(({ id, title, description, tags, plugins, initial, cover, size }) => ({
      id, title: title[lang] ?? title.en, description: description[lang] ?? description.en, tags, plugins, initial,
      cover, size,
    }));
  }

  async import(id: string, locale?: string) {
    const entry = (await this.importer.source.catalog()).find(item => item.id === id);

    if (!entry) { throw new HTTPError(404, 'EXAMPLE_NOT_FOUND', 'Unknown example.'); }

    return this.importer.import(entry, language(locale), () => {});
  }

  /** Called from GET /projects. No network wait on this path. */
  start(locale?: string): boolean {
    if (this.finished || this.closed || Date.now() < this.retryAt) { return false; }
    if (this.running) { return true; }
    const db = this.database.db;

    db.prepare(`INSERT OR IGNORE INTO example_setup (id,locale,pending)
      SELECT 1,?,CASE WHEN EXISTS (SELECT 1 FROM projects) THEN '[]' ELSE NULL END`).run(language(locale));
    const setup = db.prepare('SELECT locale,pending FROM example_setup WHERE id=1').get() as Setup;

    if (setup.pending === '[]') {
      this.finished = true;

      return false;
    }
    this.running = this.initialize(setup).catch(error => {
      if (!this.closed) {
        this.retryAt = Date.now() + 5000;
        console.warn('Initial examples are incomplete. Will retry on the next project list request.', error);
      }
    }).finally(() => { this.running = undefined; });

    return true;
  }

  async close() {
    this.closed = true;
    this.importer.source.close();
    await this.running;
  }

  private async initialize(setup: Setup) {
    const entries = await this.importer.source.catalog();
    const ids = setup.pending === null ? entries.filter(entry => entry.initial).map(entry => entry.id) : JSON.parse(setup.pending) as string[];
    const pending = new Set(ids);
    const save = () => this.database.db.prepare('UPDATE example_setup SET pending=? WHERE id=1').run(JSON.stringify([...pending]));

    save();
    const failures: unknown[] = [];

    // Newest project appears first. Publish only fully imported projects.
    for (const id of ids.reverse()) {
      if (this.closed) { return; }
      const entry = entries.find(candidate => candidate.id === id);
      const complete = () => {
        pending.delete(id);
        save();
      };

      if (!entry) { complete(); continue; }
      try {
        await this.importer.import(entry, setup.locale, complete);
      } catch (error) {
        pending.add(id);
        failures.push(error);
      }
    }
    if (failures.length) { throw new AggregateError(failures, 'Failed to import some examples.'); }
    this.finished = true;
  }
}
