import { readFile, readdir } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { skillReferences } from '../scripts/skill-references';
import { loadBuiltInSkills } from '../src/skills/built-in-skills';

const root = new URL('../../../skills/', import.meta.url);

it('ships the current command and UI action schemas with validated examples', async () => {
  const catalog = await loadBuiltInSkills(root.pathname);

  for (const [name, expected] of skillReferences()) {
    const [id, ...parts] = name.split('/');
    const reference = catalog.skills.find(skill => skill.id === id)?.references.get(parts.join('/'));

    expect(reference, 'Run pnpm --dir packages/app-server skills:generate for ' + name).toBe(expected);
  }
});

it('keeps built-in guidance in English and independent of retired transports', async () => {
  for (const file of await readdir(root, { recursive: true })) {
    if (!/\.(md|json)$/.test(file)) { continue; }
    const content = await readFile(new URL(file, root), 'utf8');

    // Plugin samples may ship translated labels. The instructions and original labels stay in English.
    const guidance = file.startsWith('create-artis-plugin/references/') && file.endsWith('.json')
      ? JSON.stringify(JSON.parse(content), (key, value: unknown) => key === 'locales' ? undefined : value) : content;

    expect(guidance, file).not.toMatch(/\p{Script=Han}/u);
    expect(content, file).not.toMatch(/\.mjs\b|--(?:session|expected-version|request-id)\b|ARTIS_TOOL_TOKEN|node_modules\/\.bin|\bdaemon\b/iu);
  }
});
