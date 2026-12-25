import assert from 'node:assert/strict';
import test from 'node:test';
import { ESLint } from 'eslint';

// Check the repository's file scopes and selectors without building a TypeScript project for snippets.
const eslint = new ESLint({
  overrideConfig: { languageOptions: { parserOptions: { project: false } } },
  ruleFilter: ({ ruleId }) => ['no-restricted-imports', 'no-restricted-syntax'].includes(ruleId),
});

async function check(filePath, code, expectedLines) {
  const [result] = await eslint.lintText(code.join('\n'), { filePath });
  assert.deepEqual(result.messages.map(message => message.line), expectedLines, JSON.stringify(result.messages));
}

test('shared packages cannot load the daemon, but Connect can', async () => {
  const imports = [
    "import '@galacean/artis-agent-daemon';",
    "export { launch } from '@galacean/artis-agent-daemon/connect';",
    "import { server } from '../../../apps/daemon/src/server';",
    "import('@galacean/artis-agent-daemon/connect');",
    "require('../../../apps/daemon/src/server');",
    "import '@galacean/artis-app-server';",
  ];
  for (const file of ['packages/plugins/src/plugin.ts', 'packages/service-host/src/host.mjs', 'packages/new/src/api.test.ts']) {
    await check(file, imports, [1, 2, 3, 4, 5]);
  }
  await check('packages/app-client/src/api.d.ts', ["type S = import('@galacean/artis-agent-daemon').Server;"], [1]);
  await check('apps/connect/src/launcher.ts', imports, []);
});

test('only address formatters may combine host and port, and tests may use local URLs', async () => {
  const addresses = [
    "fetch('http://localhost:3001');",
    "fetch('https://[::1]:4000');",
    'fetch(`http://127.0.0.1:4000/${id}`);',
    'fetch(`https://${host}:${port}/health`);',
    "fetch('https://example.test/health');",
    '// http://localhost:3001',
  ];
  await check('site/src/example.ts', addresses, [1, 2, 3, 4]);
  await check('apps/backend/src/main.js', addresses, [1, 2, 3, 4]);
  await check('packages/app-protocol/src/service-address.ts', addresses, [1, 2, 3]);
  await check('packages/workspace/src/node/runtime.ts', addresses, [1, 2, 3]);
  await check('apps/web/src/example.spec.tsx', addresses, []);
});

test('web requests respect the API and connection layers', async () => {
  const requests = [
    "fetch('/v1/projects');",
    'fetch(`/v1/projects/${id}`);',
    'const url = import.meta.env.VITE_ARTIS_SERVER_URL;',
    "const port = process.env['ARTIS_BACKEND_PORT'];",
    "fetch(client.baseUrl + '/health');",
    'fetch(`${client.baseUrl}/health`);',
    'client.getProjects();',
    'const key = [client.transport.namespace, client.baseUrl];',
  ];
  await check('apps/web/src/features/view.tsx', requests, [1, 2, 3, 4, 5, 6]);
  await check('apps/web/src/shared/api/project-files.ts', requests, [3, 4, 5, 6]);
  await check('apps/web/src/shared/api/service-connection.ts', requests, []);
  await check('apps/web/src/features/view.test.tsx', requests, []);
});
