import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error('Artis Connect requires Node.js 24 or later. With nvm, run nvm use 24 first.');
  process.exit(1);
}

// Only the repository command builds from source. The published CLI stays standalone.
const root = new URL('../', import.meta.url);
const pnpm = new URL('node_modules/pnpm/bin/pnpm.cjs', root);
if (!existsSync(pnpm)) {
  console.error('Run pnpm install --frozen-lockfile in the Artis repository root first.');
  process.exit(1);
}

// Importing this module does not start a service. It also checks that the local
// runtime packages are built. Leave running services alone on subsequent pairings.
try {
  await import('../apps/connect/dist/cli.js');
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  console.error('Building Artis Connect and its workspace dependencies…');
  execFileSync(process.execPath, [fileURLToPath(pnpm), '--filter', '@galacean/artis-connect...', 'build'], {
    cwd: root, stdio: 'inherit',
  });
}
