import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WorkCompiler } from '../src/node/work-compiler';
import { scaffoldWorkspace } from '../src/node/scaffold';
import { RemoteWorkspaceProvider } from '../src/node/remote-provider';
import { WORKSPACE_PROTOCOL_VERSION } from '../src/protocol-version';

async function connect(protocolVersion: unknown) {
  const commands: string[] = [];
  const provider = new RemoteWorkspaceProvider({
    provider: 'remote',
    rootPath: () => '/workspace',
    bootstrap: async () => ({ created: false }),
    connect: async () => ({
      fs: {
        readFile: async () => JSON.stringify({ baseUrl: 'http://localhost:15555', token: 'test' }),
        writeFile: async () => {},
      },
      run: async command => {
        commands.push(command);

        return { exitCode: 0 };
      },
      getEndpoint: async port => ({ port, endpoint: 'http://localhost:15555' }),
    }),
  });
  const workspace = await provider.open({ workspaceId: 'workspace-1', projectId: 'project-1' });

  vi.stubGlobal('fetch', async () => Response.json({
    protocolVersion, instanceId: 'instance-1', workspaceId: workspace.workspaceId,
  }));

  return { commands, launch: () => provider.ensureRuntime(workspace) };
}

afterEach(() => { vi.unstubAllGlobals(); });

it('recompiles a cached manifest from an incompatible workspace protocol', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-protocol-'));

  try {
    await scaffoldWorkspace(root);
    await writeFile(path.join(root, 'works/page.tsx'), 'export default <Text id="page" text="draft" />;');
    const first = new WorkCompiler(root, 'same');

    await first.scan();
    const cached = first.works[0].generation!;

    await writeFile(path.join(root, '.artis/context/works.json'), JSON.stringify([{ workId: 'page', hash: cached.id, deleted: false }]));
    await writeFile(path.join(root, '.artis/generations', cached.id, 'generation.json'), JSON.stringify({ ...cached, protocolVersion: WORKSPACE_PROTOCOL_VERSION + 1 }));
    const next = new WorkCompiler(root, 'same');

    await next.scan();
    expect(next.works[0].generation).toMatchObject({
      protocolVersion: WORKSPACE_PROTOCOL_VERSION, baseHash: cached.id, inputHash: cached.inputHash,
    });
    await rm(path.join(root, 'works/page.tsx'));
    await next.scan();
    await next.scan();
    expect(next.works[0].generation).toMatchObject({ operation: 'delete', protocolVersion: WORKSPACE_PROTOCOL_VERSION });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('accepts the current workspace protocol without a second version field', async () => {
  const { launch, commands } = await connect(WORKSPACE_PROTOCOL_VERSION);

  await expect(launch()).resolves.toMatchObject({ instanceId: 'instance-1' });
  expect(commands.at(-1)).toContain(' serve --root ');
});

it.each([undefined, WORKSPACE_PROTOCOL_VERSION - 1, WORKSPACE_PROTOCOL_VERSION + 1, String(WORKSPACE_PROTOCOL_VERSION)])('rejects mismatched remote workspace protocol %s before use', async version => {
  const { launch, commands } = await connect(version);

  await expect(launch()).rejects.toMatchObject({ code: 'WORKSPACE_VERSION_MISMATCH', status: 409 });
  expect(commands.at(-1)).toContain(' stop --root ');
});
