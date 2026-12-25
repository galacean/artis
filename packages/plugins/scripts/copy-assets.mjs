import { cp } from 'node:fs/promises';

for (const [source, target] of [
  ['../../../apps/design-systems/', 'ui-design/design-system-resources'],
  ['../src/ui-design/skills/', 'ui-design/skills'],
  ['../src/slides/skills/', 'slides/skills'],
  ['../src/media-generation/skills/', 'media-generation/skills'],
]) {
  await cp(new URL(source, import.meta.url), new URL('../dist/' + target, import.meta.url), { recursive: true, dereference: true });
}
