#!/usr/bin/env node
if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error('artis-connect requires Node.js 24 or newer.');
  process.exitCode = 1;
} else {
  const { runCLI } = await import('../dist/cli.js');
  await runCLI(process.argv.slice(2));
}
