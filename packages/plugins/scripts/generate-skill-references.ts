import { writeFile } from 'node:fs/promises';
import { skillReferences } from './skill-references.js';

for (const [file, content] of skillReferences()) {
  await writeFile(new URL('../src/ui-design/skills/' + file, import.meta.url), content);
}
