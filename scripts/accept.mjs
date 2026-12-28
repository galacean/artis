#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
// Keep scenario selection explicit. Some checks can call paid providers or create a sandbox.
export const checks = new Map([
  ['annotations', 'Canvas feedback. --agent codex or --agent opensandbox-codex --web <proxy-url> calls a real model. Add --vision to test image reading.'],
  ['backend', 'Backend health and project flow. --agent uses a real model.'],
  ['canvas-mcp', 'Vite dev. Canvas tools. Requires --fixture or --real (calls a model).'],
  ['connect', 'Connect pairing, CLI lifecycle and local assets. --agent uses a real model.'],
  ['document-http', 'Isolated HTML previews, relative resources and proxy mode.'],
  ['file-upload', 'Vite dev. Uploads, retries, permissions and restart.'],
  ['model-preview', 'Vite dev. 3D model rendering with local dependencies.'],
  ['pages', 'Landing page, documentation and Studio under a Pages base path.'],
  ['project-files', 'Project files, downloads and collaboration.'],
  ['runtime-discovery', 'Vite dev. Agent discovery and model selection.'],
  ['sandbox-recreation', 'Disposable OpenSandbox replacement. Requires --real.'],
  ['slides', 'Publish a deck, flip pages and download PPTX and ZIP.'],
  ['ui-intent', 'UI design, plugin lifecycle and draft streaming. Optional --core-web <URL>.'],
  ['plugin-agent', 'Real agent. Create and install a sequence reader, generate a work and verify playback. Use --agent for a real run, add --composer for a meeting mode with a task limit, or use --replay for saved files. --url and --token-file select a dedicated local test backend.'],
  ['plugin-packages', 'Connect. Install a combined plugin, reopen on a new client and toggle it on a real card.'],
  ['viewer-packages', 'Vite dev. Check sandboxed plugin readers and dependency failures.'],
  ['work-results', 'Partial saves, cancellation and replay.'],
]);

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const name = process.argv.slice(2).find(arg => arg !== '--');
  if (!name || name === '--help' || name === '--list') {
    console.log('pnpm accept <check> [options]\n');
    for (const [id, description] of checks) console.log(id.padEnd(22), description);
  } else if (!checks.has(name)) {
    console.error('Unknown check ' + name + '. Run pnpm accept --list.');
    process.exitCode = 1;
  } else {
    await import('../tests/acceptance/' + name + '.mjs');
  }
}
