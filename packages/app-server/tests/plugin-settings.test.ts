import { afterEach, beforeEach, expect, it } from 'vitest';
import { parsePluginPackage } from '@galacean/artis-app-protocol';
import type { PluginManifest } from '@galacean/artis-app-protocol';
import { AgentDatabase } from '../src/storage/database.js';
import { ProjectStore } from '../src/storage/project-store.js';
import { PluginSettingsStore } from '../src/storage/plugin-settings.js';

const plugin: PluginManifest = {
  id: 'frames', apiVersion: 1, label: 'Frames', version: '1', views: [],
  config: {
    speed: { type: 'number', title: 'Speed', default: 1, scope: 'user' },
    fps: { type: 'number', title: 'FPS', min: 1, max: 60, step: 1, default: 24, scope: 'project', agent: true },
    name: { type: 'string', title: 'Name', default: '', scope: 'service' },
  },
};
let db: AgentDatabase;
let settings: PluginSettingsStore;
let a: string;
let b: string;
const identity = 'official:frames';

beforeEach(async () => {
  db = new AgentDatabase(undefined, ':memory:');
  await db.initialize();
  settings = new PluginSettingsStore(db);
  const projects = new ProjectStore(db);

  a = projects.create({ title: 'A', titleSource: 'user' }).id;
  b = projects.create({ title: 'B', titleSource: 'user' }).id;
});
afterEach(() => db.close());

it('keeps only overrides, filters agent fields and rejects writes across scopes', () => {
  const next = settings.update(plugin, a, { identity, project: { revision: 0, values: { fps: 12 } }, service: { revision: 0, values: { name: 'shared' } } });

  expect(settings.agentValues(plugin, a)).toEqual({ fps: 12 });
  expect(settings.resolve(plugin, b)).toMatchObject({ name: 'shared', fps: 24 });
  const invalid: Record<string, number | string>[] = [{ speed: 1 }, { fps: 10.5 }, { fps: 61 }, { missing: '' }];

  for (const values of invalid) {
    expect(() => settings.update(plugin, a, { identity, project: { revision: 1, values } })).toThrow();
  }
  expect(() => settings.update(plugin, a, { identity, project: { revision: 0, values: {} }, service: { revision: 1, values: {} } })).toThrow();
  expect(settings.read(plugin, a)).toEqual(next);
  settings.update(plugin, a, { identity, project: { revision: 1, values: {} } });
  expect(settings.read(plugin, a).project).toEqual({ revision: 2, values: {} });
});

it('inherits live service defaults until the project explicitly selects a value or resets it', () => {
  const service = (revision: number, fps: number) => settings.update(plugin, undefined, { identity, service: { revision, values: { fps } } });

  service(0, 30);
  expect(settings.agentValues(plugin, a)).toEqual({ fps: 30 });
  expect(settings.snapshot(a)).toEqual([]);
  settings.update(plugin, a, { identity, project: { revision: 0, values: { fps: 24 } } });
  service(1, 48);
  expect(settings.resolve(plugin).fps).toBe(48);
  expect(settings.agentValues(plugin, b)).toEqual({ fps: 48 });
  expect(settings.agentValues(plugin, a)).toEqual({ fps: 24 });
  settings.update(plugin, a, { identity, project: { revision: 1, values: {} } });
  expect(settings.agentValues(plugin, a)).toEqual({ fps: 48 });
  expect(() => settings.update(plugin, undefined, { identity, service: { revision: 2, values: { speed: 3 } } })).toThrow();
  expect(() => settings.update(plugin, a, { identity, project: { revision: 2, values: { name: 'x' } } })).toThrow();
});

it('restores only project overrides, preserves revision safety and deletes project rows', () => {
  settings.update(plugin, a, { identity, project: { revision: 0, values: { fps: 30 } } });
  const checkpoint = settings.snapshot(a);

  settings.update(plugin, a, { identity, service: { revision: 0, values: { name: 'shared' } }, project: { revision: 1, values: {} } });
  settings.restore(a, checkpoint);
  expect(settings.read(plugin, a).project).toEqual({ revision: 3, values: { fps: 30 } });
  expect(settings.resolve(plugin, a).name).toBe('shared');
  new ProjectStore(db).delete(a);
  expect(settings.snapshot(a)).toEqual([]);
  expect(settings.resolve(plugin, b).name).toBe('shared');
});

it('never exposes prior overrides to a replacement package with the same name', () => {
  const custom = (fingerprint: string) => ({ ...plugin, userPackage: { fingerprint, renderers: [] } });

  settings.update(custom('one'), a, { identity: 'one', project: { revision: 0, values: { fps: 30 } } });
  expect(settings.resolve(custom('two'), a).fps).toBe(24);
  expect(settings.resolve(custom('one'), a).fps).toBe(30);
  expect(() => settings.update(custom('two'), a, { identity: 'one', project: { revision: 1, values: {} } })).toThrow();
});

it('validates defaults, field names and private scope at installation', () => {
  const pkg = { apiVersion: 1, id: 'frames', name: 'Frames', description: 'Player', version: '1',
    contributes: { skills: [{ id: 'make', description: 'Create', instructions: 'Create a file' }] } };
  const parse = (config: unknown) => parsePluginPackage({ ...pkg, config }, () => {});

  expect(parse(plugin.config).config).toEqual(plugin.config);
  expect(() => parse({ fps: { ...plugin.config!.fps, default: 85 } })).toThrow();
  expect(() => parse({ speed: { ...plugin.config!.speed, agent: true } })).toThrow();
  expect(() => parse({ constructor: plugin.config!.fps })).toThrow();
});
