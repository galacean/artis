import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBuiltInDesignSystems } from '../dist/design-systems/catalog.js';

const systems = await loadBuiltInDesignSystems();
const previews = {
  schemaVersion: 1,
  systems: systems.map(({ manifest, contentHash, preview, validation }) => ({
    id: manifest.id,
    revision: manifest.revision,
    contentHash,
    preview,
    validation,
  })),
};
const outputPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../design-systems/previews.json');

await writeFile(outputPath, `${JSON.stringify(previews, null, 2)}\n`, 'utf8');
console.log(`Wrote ${systems.length} design system previews to ${outputPath}.`);
