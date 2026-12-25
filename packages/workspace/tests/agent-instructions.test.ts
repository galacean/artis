import { afterEach, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WorkspaceClient } from '../src/client.js';
import { workspaceHelp } from '../src/help.js';
import { workProps } from '../src/index.js';
import { parseDeclaration, scaffoldWorkspace, startWorkspaceRuntime, WORKSPACE_INSTRUCTIONS } from '../src/node/index.js';

const roots: string[] = [];

async function createProject() {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-instructions-'));

  roots.push(root);
  await scaffoldWorkspace(root);

  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })));
});

it('refreshes managed instructions on every run without taking ownership of project Skills', async () => {
  const root = await createProject();
  const agents = path.join(root, 'AGENTS.md');
  const claude = path.join(root, 'CLAUDE.md');

  expect(await readdir(root)).not.toContain('skills');
  expect(await readFile(agents, 'utf8')).toBe(WORKSPACE_INSTRUCTIONS);
  expect(await readdir(root)).not.toContain('CLAUDE.md');
  const userSkill = path.join(root, 'skills/my-skill');

  await mkdir(userSkill, { recursive: true });
  await writeFile(path.join(userSkill, 'SKILL.md'), '# Personal instructions');
  await writeFile(path.join(root, 'package.json'), '{"private":true}');
  await writeFile(agents, 'stale');
  await scaffoldWorkspace(root);
  expect(await readFile(agents, 'utf8')).toBe(WORKSPACE_INSTRUCTIONS);
  expect(await readFile(path.join(root, 'package.json'), 'utf8')).toBe('{"private":true}');
  const runtime = await startWorkspaceRuntime({ root, workspaceId: 'test' });

  try {
    const client = new WorkspaceClient({ baseUrl: runtime.url, token: runtime.token });

    await writeFile(agents, 'manual edit');
    await writeFile(claude, 'stale');
    const first = await client.prepareAgent('CLAUDE.md');

    expect(first.instructionsHash).toMatch(/^[a-f0-9]{64}$/);
    expect(await readFile(agents, 'utf8')).toBe(WORKSPACE_INSTRUCTIONS);
    expect(await readFile(claude, 'utf8')).toBe('@AGENTS.md\n');
    const before = await stat(agents);

    expect(await client.prepareAgent('AGENTS.md')).not.toEqual(first);
    expect((await stat(agents)).ino).toBe(before.ino);
    expect(await readFile(path.join(userSkill, 'SKILL.md'), 'utf8')).toBe('# Personal instructions');
    expect(await readdir(root)).not.toContain('.agents');
    expect(await readdir(root)).not.toContain('.claude');
    expect(await readdir(path.join(root, '.artis'))).not.toContain('skills.lock.json');
    for (const payload of [{}, { instructionFormat: 'README.md' }, { instructionFormat: '../AGENTS.md' }]) {
      const response = await fetch(runtime.url + '/__artis/prepare-agent', {
        method: 'POST', headers: { authorization: `Bearer ${runtime.token}`, 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });

      expect(response.status).toBe(422);
      expect(await response.json()).toMatchObject({ code: 'INSTRUCTION_FORMAT_INVALID' });
    }
  } finally {
    await runtime.close();
  }
});

it('never follows a symlink while refreshing managed instructions', async () => {
  const root = await createProject();
  const agents = path.join(root, 'AGENTS.md');
  const draft = path.join(root, 'output/draft.md');

  await writeFile(draft, 'untouched');
  await rm(agents);
  await symlink(draft, agents);
  await expect(scaffoldWorkspace(root)).rejects.toMatchObject({ code: 'SYMLINK_REJECTED' });
  expect(await readFile(draft, 'utf8')).toBe('untouched');
});

it('documents every supported component with a declaration accepted by the compiler', () => {
  expect(workspaceHelp('components')).not.toContain('type="demo.reader"');
  const plugin = {
    id: 'demo', version: '1', views: [{ type: 'demo.reader', entryTypes: ['application/json'],
      example: 'export default <Document id="report" type="demo.reader" src="output/report/doc.json" />;' }],
  };
  const examples = workspaceHelp('components', [plugin])!.match(/export default .+;/g)!;

  const parsed = examples.map(source => parseDeclaration(source, /id="([^"]+)"/.exec(source)![1]));

  expect([...new Set(parsed.map(example => example.kind))]).toEqual(Object.keys(workProps));
  expect(parsed.filter(example => example.kind === 'Document').map(example => example.props.type)).toEqual([undefined, 'demo.reader']);
  expect(workspaceHelp('diagnostics')).toContain('resolve --review');
  expect(workspaceHelp('unknown')).toBeUndefined();
});

it('projects only task settings into read-only files and removes stale snapshots', async () => {
  const root = await createProject();
  const { syncWorkspaceInstructions } = await import('../src/node/scaffold.js');
  const manifest = { id: 'frames', version: '1', views: [], settings: { fps: 24 } };
  const file = path.join(root, '.artis/context/plugins/frames.json');

  await syncWorkspaceInstructions(root, 'AGENTS.md', [manifest]);
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ plugin: 'frames', settings: { fps: 24 } });
  expect((await stat(file)).mode & 0o222).toBe(0);
  expect(await readFile(path.join(root, '.artis/plugins/catalog.json'), 'utf8')).not.toContain('fps');
  await syncWorkspaceInstructions(root, 'AGENTS.md', []);
  await expect(stat(file)).rejects.toMatchObject({ code: 'ENOENT' });
});
