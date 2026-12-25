import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
// Tests use an isolated output so a running daemon never loses its resource directory.
export async function copyRuntimeResources(output) {
  const directory = path.join(output, 'skill-resources');
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  await cp(path.resolve(scriptDirectory, '../../../skills'), directory, { recursive: true, dereference: true });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await copyRuntimeResources(path.resolve(scriptDirectory, '../dist'));
}
