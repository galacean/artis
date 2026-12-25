import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { services } from '../dev/host-services.mjs';
import { resolveServiceUnits } from '../../packages/service-host/src/index.mjs';
import { backendConfig, connectPort, localConfig, siteConfig, verifyWebConnection, webConfigID } from '../service-config.mjs';
import { hostMCPURL, httpOrigin, localWebOrigins, servicePort, serviceURL } from '../../packages/app-protocol/src/service-address.ts';

function serviceConfig(env) {
  return { ...siteConfig(env), ...localConfig(env), ...backendConfig(env), connect: connectPort(env) };
}

test('each entry validates only the ports it needs', async () => {
  const unrelated = { ARTIS_BACKEND_PORT: 'invalid', ARTIS_CONNECT_PORT: 'invalid' };

  assert.equal(siteConfig({ ...unrelated, ARTIS_PORT: 'bad', ARTIS_SITE_PORT: '9100' }).site, 9100);
  const resolve = (ids, env) => resolveServiceUnits(services, ids, { root: process.cwd(), env, options: {} }, { status: true });
  assert.equal((await resolve(['local'], { ...unrelated, ARTIS_PORT: '4100' }))[0].specs[0].port, 4100);
  assert.equal((await resolve(['opensandbox'], { ARTIS_PORT: 'bad', ARTIS_BACKEND_PORT: '4281' }))[0].specs[0].port, 4281);
  assert.throws(() => backendConfig(unrelated), /ARTIS_BACKEND_PORT/);
  assert.throws(() => connectPort(unrelated), /ARTIS_CONNECT_PORT/);
});

test('only standalone listeners and Connect may request an ephemeral port', () => {
  assert.equal(servicePort('0', 4181, 'port', { allowEphemeral: true }), 0);
  assert.throws(() => serviceConfig({ ARTIS_BACKEND_PORT: '0' }));
  assert.throws(() => serviceConfig({ ARTIS_PORT: '0' }));
  assert.throws(() => servicePort('', 4181, 'port', { allowEphemeral: true }));
});

test('independent development instances agree on all consumer addresses', () => {
  const env = { ARTIS_WEB_PORT: '3101', ARTIS_PORT: '4100', ARTIS_SITE_PORT: '8100',
    ARTIS_BACKEND_PORT: '4281', ARTIS_BACKEND_WEB_PORT: '4131', ARTIS_CONNECT_PORT: '0' };
  const config = serviceConfig(env);

  assert.equal(config.webURL, 'http://127.0.0.1:3101');
  assert.equal(config.connectAppURL, 'http://localhost:3101');
  assert.deepEqual(localWebOrigins(config.web), [config.webURL, config.connectAppURL]);
  assert.equal(config.daemonURL, 'http://127.0.0.1:4100');
  assert.equal(config.backendURL, 'http://127.0.0.1:4281');
  assert.equal(config.backendWebURL, 'http://127.0.0.1:4131');
  assert.equal(config.site, 8100);
  assert.equal(config.connect, 0);
  assert.equal(config.localNamespace, serviceConfig({ ...env, ARTIS_PORT: '4200' }).localNamespace);
  assert.notEqual(config.localNamespace, serviceConfig({ ...env, ARTIS_AGENT_DATA_DIR: '/another/project' }).localNamespace);
  for (const port of ['0', '-1', '1.2', '65536', '3001x', '']) assert.throws(() => serviceConfig({ ARTIS_WEB_PORT: port }));
});

test('conflicts apply only to selected listeners', async () => {
  const env = { ARTIS_WEB_PORT: '4100', ARTIS_BACKEND_PORT: '4100' };
  const resolve = ids => resolveServiceUnits(services, ids, { root: process.cwd(), env, options: {} }, { status: true });
  await resolve(['local']);
  await assert.rejects(resolve(['local', 'opensandbox']), /端口冲突/);
});

test('MCP uses the same nested mount as HTTP and rejects escaped, ambiguous or credentialed URLs', () => {
  for (const base of ['https://example.test/gateway/artis', 'https://example.test/gateway/artis/']) {
    assert.equal(hostMCPURL(base), 'https://example.test/gateway/artis/v1/mcp');
    assert.throws(() => serviceURL(base, '/../escape'));
    assert.throws(() => serviceURL(base, 'https://example.test/gateway/artis-other/v1'));
  }
  for (const base of ['file:///tmp/test', 'https://user:pass@example.test', 'https://example.test/api?query=1', 'https://example.test/api#fragment']) {
    assert.throws(() => hostMCPURL(base));
  }
  assert.equal(httpOrigin('::1', 8080), 'http://[::1]:8080');
});

test('a busy Web port cannot be reused for another connection', async t => {
  const server = createServer((_req, res) => res.end(webConfigID('/artis-api', 'http://localhost:4200')));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = httpOrigin('127.0.0.1', server.address().port);
  await verifyWebConnection(origin, webConfigID('/artis-api', 'http://localhost:4200'));
  await assert.rejects(verifyWebConnection(origin, webConfigID('/artis-api', 'http://localhost:4300')), /停止旧进程/);
  await assert.rejects(verifyWebConnection(origin, webConfigID('http://localhost:4200')), /停止旧进程/);
});
