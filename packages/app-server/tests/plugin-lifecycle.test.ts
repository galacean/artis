import { WorkspaceClient } from '@galacean/artis-workspace/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Router } from 'express';
import type { CreateRunRequest, PluginManifest } from '@galacean/artis-app-protocol';
import { AgentDatabase } from '../src/storage/database.js';
import { userPlugin, validatePackage } from '../src/extension-packages.js';
import { PluginHost } from '../src/plugin-host.js';
import type { PluginServices, ServerPlugin } from '../src/plugin-host.js';
import { HostToolRegistry } from '../src/runtimes/host-tool-registry.js';
import { loadBuiltInSkills } from '../src/skills/built-in-skills.js';
import { WorkspaceProjectHost } from '../src/workspaces/project-host.js';

const manifest: PluginManifest = {
  id: 'example', apiVersion: 1, version: '1', views: [], label: 'Example',
  tools: [{ name: 'example_read', scopes: ['example:read'] }],
};

describe('plugin lifetime', () => {
  let database: AgentDatabase;
  let host: PluginHost;
  let registry: HostToolRegistry;
  const disposed = vi.fn();
  const entry: ServerPlugin = {
    manifest,
    activate: () => ({
      dispose: disposed,
      tools: [{ name: 'example_read', requiredScopes: ['example:read'], domain: 'example', sideEffectLevel: 'read',
        description: 'Read', inputSchema: {}, isAvailable: () => true, execute: async () => 'ok' }],
    }),
  };
  const switchPlugins = vi.fn(async (_next: unknown, _previous: unknown, commit: () => void) => commit());
  const initialize = async (plugins: ServerPlugin[] = [entry]) => {
    host = new PluginHost();
    registry = new HostToolRegistry();
    await host.initialize(plugins, { database, views: { router: Router() }, workspaces: { switchPlugins } } as unknown as PluginServices, registry, await loadBuiltInSkills());
  };

  beforeEach(async () => {
    disposed.mockClear();
    database = new AgentDatabase(undefined, ':memory:');
    await database.initialize();
    await initialize();
  });
  afterEach(() => { host.close(); database.close(); });

  it('checks installed mode parameters before leasing a run and only routes selected tasks to the skill', async () => {
    const plugin = userPlugin(validatePackage({
      apiVersion: 1, name: 'Notes', description: 'Notes', id: 'notes', version: '1',
      contributes: {
        skills: [{ id: 'write', description: 'Write notes', instructions: 'Summarize the conversation' }],
        composerMode: { skill: 'write', label: 'Notes', controls: [
          { key: 'limit', title: 'Limit', type: 'number', min: 1, max: 5, step: 1, default: 2 },
        ] },
      },
    }));

    host.close();
    await initialize([plugin]);
    const request = (input: unknown): CreateRunRequest => ({
      protocolVersion: 1, projectId: 'project', conversationId: 'chat', clientRequestId: 'fixture',
      runtimeId: 'fixture', agentId: 'agent', task: { kind: 'agent', pluginPreferences: { 'user-notes': input } }, message: 'Summarize',
      canvasRevision: 1, canvasVersion: 1, canvasContentHash: 'snapshot',
      canvasSnapshot: {
        protocolVersion: 1, canvasRevision: 1, snapshotId: 'snapshot', capturedAt: new Date().toISOString(),
        document: { elements: [] }, selection: { selectedIds: [] }, viewport: { x: 0, y: 0, zoom: 1 },
        capabilities: { commands: [], readOnly: true, maxCommands: 1 },
      },
    });

    for (const invalid of [null, [], {}, { limit: 0 }, { limit: '2' }, { limit: 1.5 }, { limit: 3, other: true }]) {
      expect(() => host.acquire('invalid', request(invalid))).toThrow('Invalid composer preferences');
    }
    const valid = request({ limit: 3 });

    host.acquire('selected', valid);
    expect(host.instructions('selected', { kind: 'agent' })).not.toContain('user-notes');
    await host.setEnabled('user-notes', false);
    expect(host.instructions('selected', valid.task)).toContain('user-notes--write');
    expect(() => host.acquire('later', valid)).toThrow('Plugin preferences unavailable');
    host.end('selected');
  });

  it('refreshes a remote plugin catalog without opening the sandbox path on the service host', async () => {
    const prepare = vi.spyOn(WorkspaceClient.prototype, 'prepareAgent').mockResolvedValue({ instructionsHash: 'refreshed' });
    const commit = vi.fn();
    const previous = { plugins: [], skills: await loadBuiltInSkills() };
    const next = { ...previous, plugins: [manifest] };
    const remote = { id: 'remote', project_id: 'p', conversation_id: 'c', root_path: '/dev/null/remote-only' };
    const workspaces = Object.assign(Object.create(WorkspaceProjectHost.prototype) as object, {
      handles: new Map([[remote.id, { connection: { baseUrl: 'http://localhost', token: 'test' }, workspace: { rootPath: remote.root_path } }]]),
      pluginChanges: Promise.resolve(), runOwners: new Map(), formats: new Map(),
      pluginWorkspaces: () => [remote], retainedTypes: () => ({}), lifecycle: { retain: async () => () => undefined },
    }) as unknown as WorkspaceProjectHost;

    try {
      await workspaces.switchPlugins(next, previous, commit);
      expect(prepare).toHaveBeenCalledWith('AGENTS.md', [expect.objectContaining({ id: manifest.id })], {});
      expect(commit).toHaveBeenCalledOnce();
    } finally { prepare.mockRestore(); }
  });

  it('keeps the published catalog and grants when files cannot be refreshed, and releases a rejected registration', async () => {
    const original = host.catalog();

    switchPlugins.mockRejectedValueOnce(new Error('offline'));
    await expect(host.setEnabled('example', false)).rejects.toThrow('offline');
    expect(host.catalog()).toEqual(original);
    expect(registry.get('example_read')).toBeDefined();
    expect(disposed).not.toHaveBeenCalled();
    await host.setEnabled('example', false);
    const inactive = host.catalog();

    switchPlugins.mockRejectedValueOnce(new Error('conflict'));
    await expect(host.setEnabled('example', true)).rejects.toThrow('conflict');
    expect(host.catalog()).toEqual(inactive);
    expect(registry.get('example_read')).toBeUndefined();
    expect(disposed).toHaveBeenCalledTimes(2);
    host.close();
    await initialize();
    expect(host.catalog().enabled).toEqual([]);
  });

  it('restores only the leased instances and contracted scopes, without publishing them to other runs', async () => {
    host.acquire('old');
    host.restrict('old', ['canvas:inspect']);
    await host.setEnabled('example', false);
    host.close();
    await initialize([entry, { manifest: { ...manifest, tools: [], id: 'later' } }]);
    expect(await host.restore('old')).toBe(true);
    expect(host.entries('old').map(item => item.manifest.id)).toEqual(['example']);
    expect(host.scopes('old', ['canvas:inspect', 'canvas:export'])).toEqual(['canvas:inspect']);
    host.acquire('new');
    expect(host.entries('new').map(item => item.manifest.id)).toEqual(['later']);
    host.end('old');
    expect(registry.get('example_read')).toBeUndefined();
    expect(await host.restore('old')).toBe(false);
    expect(host.entries('old')).toEqual([]);
  });

  it('blocks recovery if the original plugin was upgraded or removed', async () => {
    host.acquire('old');
    host.close();
    await initialize([{ ...entry, manifest: { ...manifest, version: '2' } }]);
    expect(await host.restore('old')).toBe(false);
    expect(host.entries('old')).toEqual([]);
    host.close();
    await initialize([]);
    expect(await host.restore('old')).toBe(false);
  });

  it('restores affected idle workspaces in reverse order after a partial write', async () => {
    const previous = { plugins: [manifest], skills: await loadBuiltInSkills() };
    const next = { plugins: [], skills: previous.skills };
    const commit = vi.fn();
    const calls: string[] = [];
    const workspaces = Object.assign(Object.create(WorkspaceProjectHost.prototype) as object, {
      handles: new Map([['a', {}], ['b', {}], ['c', {}]]),
      pluginChanges: Promise.resolve(),
      runOwners: new Map([['b', 'existing-run']]),
      pluginWorkspaces: () => ['a', 'b', 'c'].map(id => ({ id })),
      writePlugins: async (row: { id: string }, catalog: typeof previous) => {
        calls.push(row.id + '-' + catalog.plugins.length);
        if (row.id === 'c' && catalog === next) { throw new Error('disk full'); }
      },
    }) as unknown as WorkspaceProjectHost;

    await expect(workspaces.switchPlugins(next, previous, commit)).rejects.toThrow('disk full');
    expect(commit).not.toHaveBeenCalled();
    expect(calls).toEqual(['a-0', 'c-0', 'c-1', 'a-1']);
  });
});
