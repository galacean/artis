import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { composeBuiltInSkillsIndex, hashSkillSnapshotFiles, loadBuiltInSkills, matchesBuiltInCommandArgs } from '@galacean/artis-app-server/skills/built-in-skills';

const validCommands = {
  schemaVersion: 1,
  commands: [{
    id: 'item.test',
    description: 'Test one item.',
    argsSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['itemId'],
      properties: { itemId: { type: 'string', minLength: 1 } },
    },
    example: { itemId: 'title' },
  }],
};

async function writeSkill (root: string, options: { commands?: unknown; name?: string; reference?: string } = {}): Promise<void> {
  const skillDirectory = path.join(root, 'test-skill');
  const reference = options.reference ?? 'references/commands.json';

  await mkdir(path.join(skillDirectory, 'references'), { recursive: true });
  await writeFile(path.join(skillDirectory, 'SKILL.md'), [
    '---',
    `name: ${options.name ?? 'test-skill'}`,
    'description: Test Skill.',
    'metadata:',
    '  references:',
    `    - ${reference}`,
    '---',
    '',
    '# Test Skill',
    '',
    'Follow the test workflow.',
  ].join('\n'));
  if (reference === 'references/commands.json') {
    await writeFile(path.join(skillDirectory, reference), JSON.stringify(options.commands ?? validCommands));
  }
}

describe('built-in Skills', () => {
  it('loads repository Skills and advertises metadata without inline bodies', async () => {
    const catalog = await loadBuiltInSkills();
    const localPrompt = composeBuiltInSkillsIndex(catalog);

    expect(catalog.skills.map(skill => skill.id)).toEqual(['artis-canvas', 'create-artis-plugin', 'creative-consultation']);
    expect(catalog.commands.map(command => command.id)).toContain('item.updateExtension');
    expect(catalog.contentHash).toBe(hashSkillSnapshotFiles(catalog.snapshotFiles));
    expect(catalog.snapshotFiles.has('daemon-transport.mjs')).toBe(false);
    expect(catalog.snapshotFiles.has('artis-canvas/scripts/canvas-read.mjs')).toBe(false);
    expect(new Set(catalog.commands.map(command => command.id)).size).toBe(catalog.commands.length);
    expect(catalog.commands.map(command => command.id)).toContain('asset.import');
    expect(catalog.commands.map(command => command.id)).toContain('sprite.createFromCut');
    expect(catalog.commands.map(command => command.id)).not.toContain('effects.setRuntimeVisibility');
    expect(localPrompt).toContain('- artis-canvas:');
    expect(localPrompt).toContain(catalog.skills[0].contentHash);
    for (const skill of catalog.skills) {
      expect(localPrompt).not.toContain(skill.instructions);
      for (const content of skill.references.values()) {expect(localPrompt).not.toContain(content);}
    }
    const mediaSkill = (await loadBuiltInSkills(new URL('../../../../packages/plugins/src/media-generation/skills/', import.meta.url).pathname)).skills.find(skill => skill.id === 'media-generation');
    const canvasSkill = catalog.skills.find(skill => skill.id === 'artis-canvas');
    const uiDesignSkill = (await loadBuiltInSkills(new URL('../../../../packages/plugins/src/ui-design/skills/', import.meta.url).pathname)).skills.find(skill => skill.id === 'ui-design');

    expect(mediaSkill?.instructions).toContain('continue with the `artis-canvas` Skill\'s generated-media handoff');
    expect(mediaSkill?.instructions).toContain('Never silently turn a video request into a still image');
    expect(mediaSkill?.instructions).toContain('Motion cues in any language');
    expect(mediaSkill?.instructions).toContain('if `creative_read` returns `executionProgress`, do not regenerate `completedAssets`');
    expect(mediaSkill?.instructions).toContain('use confirmed `inputAssetIds` from the brief as reference paths for every requested image');
    expect(mediaSkill?.instructions).toContain('wait for its applied receipt before generating the next');
    expect(mediaSkill?.instructions).toContain('Never invent fabric composition, sizing, fit, care, printing process, or performance claims');
    const creativeSkill = catalog.skills.find(skill => skill.id === 'creative-consultation');

    expect(creativeSkill?.instructions).toContain('Give each interaction field a distinct `factKey`');
    expect(creativeSkill?.instructions).toContain('require `quantity` to be confirmed');
    expect(creativeSkill?.instructions).toContain('For a follow-up to a delivered session');
    expect(mediaSkill?.instructions).not.toContain('"schemas"');
    expect(canvasSkill?.instructions).toContain('## Generated Media Handoff');
    expect(canvasSkill?.instructions).toContain('.artis/context/canvas.json');
    expect(canvasSkill?.instructions).not.toContain('.artis/canvas.json');
    expect(canvasSkill?.instructions).toContain('## Element names');
    expect(canvasSkill?.instructions).toContain('Only `type: "text"` may omit a name');
    expect(mediaSkill?.instructions).toContain('reuse the original naming context');
    expect(canvasSkill?.instructions).toContain('following the `item.create` schema in `references/commands.json`');
    expect(canvasSkill?.instructions).toContain('`property.sizeMode`');
    expect(canvasSkill?.instructions).toContain('`property.width`');
    expect(canvasSkill?.instructions).toContain('`property.image`');
    expect(canvasSkill?.instructions).toContain('`property.video`');
    expect(uiDesignSkill?.instructions).toContain('The host owns workflow state');
    expect(uiDesignSkill?.instructions).toContain('reuses the existing artifact title');
    expect(uiDesignSkill?.instructions).toContain('never poll in a loop with `ui_workflow_read`');
    expect(uiDesignSkill?.instructions).toContain('host-provided `ui_workflow_read`');
    expect(uiDesignSkill?.references.has('references/workflow-contract.md')).toBe(true);
    expect(uiDesignSkill?.references.get('references/workflow-contract.md')).toContain('never poll in a loop with `read`');
    const createCommand = catalog.commands.find(command => command.id === 'item.create');

    expect(createCommand?.description).toContain('generated image, use type sprite');
    expect(createCommand?.description).toContain('For a generated video, use type video');
    expect(matchesBuiltInCommandArgs(createCommand!, { schemas: [
      { type: 'sprite', name: 'Hero', property: { image: 'resource', sizeMode: 'auto' } },
      { type: 'text', property: { text: 'Title' } },
    ] })).toBe(true);
    const remove = catalog.commands.find(command => command.id === 'item.delete')!;

    expect(matchesBuiltInCommandArgs(remove, { itemId: 'a' })).toBe(true);
    expect(matchesBuiltInCommandArgs(remove, { itemIds: ['a', 'b'] })).toBe(true);
    expect(matchesBuiltInCommandArgs(remove, { itemId: 'a', itemIds: ['b'] })).toBe(false);
  });

  it('requires meaningful name fields for non-text creation, imports, and groups', async () => {
    const catalog = await loadBuiltInSkills();
    const create = catalog.commands.find(command => command.id === 'item.create')!;
    const assetImport = catalog.commands.find(command => command.id === 'asset.import')!;
    const group = catalog.commands.find(command => command.id === 'item.group')!;

    expect(matchesBuiltInCommandArgs(create, { schemas: { type: 'text', property: { text: 'Hello' } } })).toBe(true);
    for (const type of ['sprite', 'video', 'frame', 'group', 'card', 'generator', 'effects']) {
      expect(matchesBuiltInCommandArgs(create, { schemas: { type, name: 'Product introduction', property: {} } })).toBe(true);
      for (const name of [undefined, '', '  \n', 42]) {
        const schema = { type, property: {}, ...(name === undefined ? {} : { name }) };

        expect(matchesBuiltInCommandArgs(create, { schemas: schema })).toBe(false);
      }
    }
    const source = { type: 'url', url: 'artis-resource:febd5aa2a0ba22bd6419e1801e5e4565e5955276d15a63d492638ac7814e30bf.png' };

    expect(matchesBuiltInCommandArgs(assetImport, { kind: 'image', source, schema: { name: 'Product photo' } })).toBe(true);
    expect(matchesBuiltInCommandArgs(assetImport, { kind: 'image', source })).toBe(false);
    expect(matchesBuiltInCommandArgs(assetImport, { kind: 'image', source, schema: { name: ' ' } })).toBe(false);
    expect(matchesBuiltInCommandArgs(group, { childrenIds: ['title', 'subtitle'], name: 'Page heading' })).toBe(true);
    expect(matchesBuiltInCommandArgs(group, { childrenIds: ['title', 'subtitle'] })).toBe(false);
  });

  it('rejects invalid frontmatter and missing declared references', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'artis-skill-validation-'));

    try {
      await writeSkill(root, { name: 'wrong-name' });
      await expect(loadBuiltInSkills(root)).rejects.toThrow('frontmatter name must match');
      await rm(path.join(root, 'test-skill'), { recursive: true, force: true });
      await writeSkill(root, { reference: 'references/missing.md' });
      await expect(loadBuiltInSkills(root)).rejects.toThrow('is missing or not a file');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects command examples that do not match their argument schema', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'artis-command-validation-'));

    try {
      await writeSkill(root, {
        commands: {
          ...validCommands,
          commands: [{ ...validCommands.commands[0], example: { itemId: 42 } }],
        },
      });
      await expect(loadBuiltInSkills(root)).rejects.toThrow('example does not match argsSchema');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('matches additional properties, unique objects, and Unicode lengths using JSON Schema semantics', () => {
    const command = {
      id: 'item.test',
      description: 'Test schema semantics.',
      skillId: 'test-skill',
      example: {},
      argsSchema: {
        type: 'object',
        properties: {
          label: { type: 'string', minLength: 2 },
          values: { type: 'array', uniqueItems: true, items: { type: 'object', properties: {}, additionalProperties: true } },
        },
        additionalProperties: { type: 'string' },
      },
    };

    expect(matchesBuiltInCommandArgs(command, { label: 'ab', extra: 'ok' })).toBe(true);
    expect(matchesBuiltInCommandArgs(command, { label: 'ab', extra: 1 })).toBe(false);
    expect(matchesBuiltInCommandArgs(command, { label: '😀' })).toBe(false);
    expect(matchesBuiltInCommandArgs(command, { label: 'ab', values: [{ a: 1, b: 2 }, { b: 2, a: 1 }] })).toBe(false);
  });

  it('discovers a newly added second Skill without activation configuration', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'artis-skill-discovery-'));

    try {
      await writeSkill(root);
      const secondDirectory = path.join(root, 'another-skill');

      await mkdir(secondDirectory);
      await writeFile(path.join(secondDirectory, 'SKILL.md'), [
        '---',
        'name: another-skill',
        'description: Another Skill.',
        '---',
        '',
        '# Another Skill',
        '',
        'Follow another workflow.',
      ].join('\n'));

      const catalog = await loadBuiltInSkills(root);

      expect(catalog.skills.map(skill => skill.id)).toEqual(['another-skill', 'test-skill']);
      expect(composeBuiltInSkillsIndex(catalog)).toContain('- another-skill:');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('assigns a new content hash when a captured Skill file changes', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'artis-skill-content-hash-'));

    try {
      await writeSkill(root);
      const skillDirectory = path.join(root, 'test-skill');
      const first = await loadBuiltInSkills(root);

      await mkdir(path.join(skillDirectory, 'scripts'), { recursive: true });
      await writeFile(path.join(skillDirectory, 'scripts/tool.mjs'), 'export const version = 2;\n');
      const second = await loadBuiltInSkills(root);

      expect(second.contentHash).not.toBe(first.contentHash);
      expect(first.snapshotFiles.has('test-skill/scripts/tool.mjs')).toBe(false);
      expect(second.snapshotFiles.get('test-skill/scripts/tool.mjs')).toContain('version = 2');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
