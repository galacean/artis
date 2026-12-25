import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { expect, it } from 'vitest';

it('serves authenticated project APIs and only the remote runtime without allocating a sandbox', async () => {
  const data = await mkdtemp(path.join(tmpdir(), 'artis-backend-test-'));
  const child = spawn(process.execPath, ['dist/main.js'], {
    cwd: new URL('../', import.meta.url),
    env: {
      PATH: process.env.PATH,
      ARTIS_BACKEND_PORT: '0',
      ARTIS_BACKEND_DATA_DIR: data,
      OPEN_SANDBOX_DOMAIN: '127.0.0.1:1',
      OPEN_SANDBOX_API_KEY: 'test-only',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exited = once(child, 'exit');
  const timeout = setTimeout(() => child.kill('SIGKILL'), 15_000);

  try {
    let url = '';

    for await (const line of createInterface({ input: child.stdout })) {
      const match = /listening at (http:\/\/127\.0\.0\.1:\d+)/.exec(line);

      if (match) {
 url = match[1];

 break;
}
    }
    expect(url).toBeTruthy();
    const token = await readFile(path.join(data, 'access-token'), 'utf8');
    const headers = { authorization: 'Bearer ' + token, origin: 'http://127.0.0.1:4031' };

    expect((await fetch(url + '/v1/projects')).status).toBe(401);
    expect((await fetch(url + '/v1/projects', { headers: { ...headers, origin: 'https://other.test' } })).status).toBe(403);
    const result = await fetch(url + '/v1/runtimes', { headers });

    expect(result.status).toBe(200);
    expect((await result.json()).runtimes).toEqual([expect.objectContaining({ runtimeId: 'opensandbox-codex' })]);
    const created = await fetch(url + '/v1/projects', {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ protocolVersion: 1, title: 'Standalone host', titleSource: 'user' }),
    });

    expect(created.status).toBe(201);
    const project = (await created.json()).project;

    expect(project.title).toBe('Standalone host');
  } finally {
    child.kill('SIGTERM');
    await exited;
    clearTimeout(timeout);
    await rm(data, { recursive: true, force: true });
  }
}, 20_000);
