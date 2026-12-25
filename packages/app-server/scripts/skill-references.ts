import { readFileSync } from 'node:fs';
import { getBuiltInAgentCommandIds, getBuiltInAgentCommandMetadata } from '@galacean/artis-agent-sdk/bridge';

export function skillReferences (): Map<string, string> {
  const descriptions = JSON.parse(readFileSync(new URL('./canvas-examples.json', import.meta.url), 'utf8')) as
    { id: string; description: string; example: Record<string, unknown> }[];
  const byId = new Map(descriptions.map(entry => [entry.id, entry]));
  const commands = getBuiltInAgentCommandIds().map(id => {
    const sample = byId.get(id);

    if (!sample) { throw new Error('Missing Canvas example for ' + id); }

    return { ...sample, argsSchema: getBuiltInAgentCommandMetadata(id)!.argsSchema };
  });

  if (commands.length !== descriptions.length) { throw new Error('Canvas examples include duplicate or removed commands.'); }

  return new Map([
    ['artis-canvas/references/commands.json', JSON.stringify({ schemaVersion: 1, commands }, null, 2) + '\n'],
  ]);
}
