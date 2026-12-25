import { it, expect } from 'vitest';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { parseDeclaration, scaffoldWorkspace, startWorkspaceRuntime } from '../src/node/index.js';
import { WorkspaceClient } from '../src/client.js';

it('refreshes instructions and types and validates declared resources on the same workspace runtime', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-plugin-'));

  await scaffoldWorkspace(root);
  const runtime = await startWorkspaceRuntime({ root, workspaceId: 'example' });

  try {
    const client = new WorkspaceClient({ baseUrl: runtime.url, token: runtime.token });
    const plugins = [{ id: 'test', version: '1', instructions: 'Use test.pages', views: [{ type: 'test.pages', entryTypes: ['application/json'], resources: { list: 'slides', path: 'src', mediaTypes: ['image/svg+xml'] } }] }];
    const first = await client.prepareAgent('AGENTS.md', plugins);

    expect(await readFile(path.join(root, 'AGENTS.md'), 'utf8')).toContain('Use test.pages');
    expect(await readFile(path.join(root, '.artis/authoring.d.ts'), 'utf8')).toContain('"test.pages"');
    await mkdir(path.join(root, 'output/deck'));
    await writeFile(path.join(root, 'works/deck.tsx'), 'export default <Document id="deck" type="test.pages" src="output/deck/pages.json" root="output/deck" />;');
    await writeFile(path.join(root, 'output/deck/pages.json'), '{"slides":[{"src":"01.svg"}]}');
    expect((await client.check()).works[0].diagnostics[0].code).toBe('PLUGIN_RESOURCE');
    await writeFile(path.join(root, 'output/deck/01.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect((await client.check()).works[0].status).toBe('ready');
    expect(await client.prepareAgent('AGENTS.md', [], { deck: 'test.pages' })).not.toEqual(first);
    expect(await readFile(path.join(root, 'AGENTS.md'), 'utf8')).not.toContain('Use test.pages');
    expect(await readFile(path.join(root, '.artis/authoring.d.ts'), 'utf8')).toContain('id: "deck"');
    await writeFile(path.join(root, 'output/deck/01.svg'), '<svg width="100"/>');
    expect((await client.check()).works[0].diagnostics[0].code).toBe('PLUGIN_UNAVAILABLE');
  } finally {
    await runtime.close();
    await rm(root, { recursive: true, force: true });
  }
});

it('uses one Document component for ordinary and typed packages', () => {
  const parse = (type: string) => parseDeclaration(`export default <Document id="deck" src="output/deck.json" ${type} />`, 'deck');

  expect(parse('').props.type).toBeUndefined();
  expect(parse('type="slides.deck"').props.type).toBe('slides.deck');
  for (const invalid of ['type=""', 'type="slides"', 'type={dynamic}', 'type="slides.deck" type="demo.doc"']) {
    expect(() => parse(invalid)).toThrow();
  }
  expect(() => parseDeclaration('export default <Image id="pic" type="slides.deck" src="output/pic.png" />', 'pic')).toThrow();
});
