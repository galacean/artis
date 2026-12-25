import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { it } from 'vitest';

it('loads the client without any renderer modules and exposes them only on the browser entry', async () => {
  const script = `
    import { registerHooks } from 'node:module';
    import assert from 'node:assert/strict';
    const hook = registerHooks({
      load(url, context, nextLoad) {
        assert(!url.includes('/dist/renderer/'), 'Renderer eagerly loaded: ' + url);
        return nextLoad(url, context);
      },
    });
    const client = await import('@galacean/artis-app-client');
    assert.equal(typeof client.AppClient, 'function');
    assert.equal(client.mountDocument, undefined);
    hook.deregister();
    const renderer = await import('@galacean/artis-app-client/renderer');
    assert.equal(typeof renderer.mountDocument, 'function');
    assert.equal(typeof renderer.DocumentRendererRegistry, 'function');
  `;

  await promisify(execFile)(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: new URL('../', import.meta.url),
  });
});
