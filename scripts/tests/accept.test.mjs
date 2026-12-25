import assert from 'node:assert/strict';
import { readdir, readFile, access } from 'node:fs/promises';
import { test } from 'node:test';
import { checks } from '../accept.mjs';

test('every acceptance scenario is discoverable and has valid local script imports', async () => {
  const base = new URL('../../tests/acceptance/', import.meta.url);
  const files = (await readdir(base)).filter(file => file.endsWith('.mjs'));

  assert.deepEqual(files.sort(), [...checks.keys()].map(name => name + '.mjs').concat(['annotation-alignment.mjs', 'browser.mjs', 'options.mjs', 'model-fixtures.mjs']).sort());
  for (const file of files) {
    const url = new URL(file, base);
    const source = await readFile(url, 'utf8');

    for (const [, dependency] of source.matchAll(/^import .*? from ['"](\.[^'"]+\.mjs)['"]/gm)) {
      if (dependency.includes('node_modules')) continue;
      await access(new URL(dependency, url));
    }
  }
});
