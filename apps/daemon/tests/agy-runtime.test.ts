import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createAgyRuntime } from '../src/runtimes/agy/index.js';
import { parseAgyModels } from '../src/runtimes/agy/probe.js';

describe('agy CLI detection', () => {
  const directories: string[] = [];

  afterEach(async () => {
    await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
  });

  async function createCLI (source: string): Promise<string> {
    const directory = await mkdtemp(path.join(tmpdir(), 'artis-agy-probe-'));

    directories.push(directory);
    const executablePath = path.join(directory, 'fake agy.mjs');

    await writeFile(executablePath, `#!/usr/bin/env node\nif (process.argv.slice(2).join(' ') === 'acp --help') { process.stdout.write('Usage: agy acp\\n--sandbox Run in a sandbox\\n'); process.exit(0); }\nif (process.argv.slice(2).join(' ') !== '--version') process.exit(42);\n${source}\n`, { mode: 0o700 });

    return executablePath;
  }

  it.each(['1.5.27', 'agy 1.5.27', 'agy version v1.5.27'])('detects version %s and advertises execution support', async output => {
    const executablePath = await createCLI(`process.stdout.write(${JSON.stringify(output)});`);
    const runtime = createAgyRuntime({ environment: { ...process.env, ARTIS_AGENT_AGY_PATH: executablePath } });

    await expect(runtime.detect()).resolves.toMatchObject({
      runtimeId: 'agy', available: true, version: '1.5.27',
    });
    await expect(runtime.listModels?.()).resolves.toMatchObject({ modelsSource: 'fallback' });
    expect(runtime.descriptor.capabilities).toContain('canvas-command-proposals');
  });

  it('honors the explicit executable path and accepts a version written to stderr', async () => {
    const executablePath = await createCLI("process.stderr.write('1.5.27\\n');");
    const runtime = createAgyRuntime({ executablePath, environment: { ...process.env, ARTIS_AGENT_AGY_PATH: '/missing/agy' } });

    await expect(runtime.detect()).resolves.toMatchObject({ version: '1.5.27', available: true });
  });

  it('reports a missing executable without rejecting discovery', async () => {
    const runtime = createAgyRuntime({ executablePath: path.join(tmpdir(), 'artis-missing-agy', 'agy') });

    await expect(runtime.detect()).resolves.toMatchObject({ available: false, reason: expect.stringContaining('ENOENT') });
  });

  it('rejects a version-only CLI whose help does not advertise sandboxed ACP', async () => {
    const executablePath = await createCLI("process.stdout.write('1.5.28');");

    await writeFile(executablePath, "#!/usr/bin/env node\nprocess.stdout.write(process.argv.includes('--version') ? '1.5.28' : 'Usage: agy acp');\n", { mode: 0o700 });

    await expect(createAgyRuntime({ executablePath }).detect()).resolves.toMatchObject({ available: false, reason: expect.stringContaining('--sandbox') });
  });

  it('rejects an installed CLI that cannot run the ACP help command', async () => {
    const executablePath = await createCLI("process.stdout.write('1.5.28');");

    await writeFile(executablePath, "#!/usr/bin/env node\nif (process.argv.includes('--version')) process.stdout.write('1.5.28'); else process.exitCode = 1;\n", { mode: 0o700 });

    await expect(createAgyRuntime({ executablePath }).detect()).resolves.toMatchObject({ available: false, reason: expect.stringContaining('ACP') });
  });

  it('discovers live models only after compatibility checks and never runs an inference probe', async () => {
    const executablePath = await createCLI('');
    const callsPath = path.join(path.dirname(executablePath), 'calls.jsonl');

    await writeFile(executablePath, `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
const args = process.argv.slice(2).join(' ');
appendFileSync(${JSON.stringify(callsPath)}, args+'\\n');
if (args === '--version') process.stdout.write('1.5.28');
else if (args === 'acp --help') process.stdout.write('Usage: agy acp\\n--sandbox Run in a sandbox');
else if (args === 'models') process.stdout.write('gemini-test\\tGemini Test\\n');
else process.exitCode = 42;
`, { mode: 0o700 });

    const runtime = createAgyRuntime({ executablePath });

    await expect(runtime.detect()).resolves.toMatchObject({ available: true });
    expect((await readFile(callsPath, 'utf8')).trim().split('\n')).toEqual(['--version', 'acp --help']);
    await expect(runtime.listModels?.()).resolves.toMatchObject({ modelsSource: 'live', models: [{ id: 'default' }, { id: 'gemini-test' }] });
    expect((await readFile(callsPath, 'utf8')).trim().split('\n')).toEqual(['--version', 'acp --help', 'models']);
  });

  it('does not treat a failed version command as an installed CLI', async () => {
    const executablePath = await createCLI("process.stdout.write('1.5.27'); process.exitCode = 2;");

    await expect(createAgyRuntime({ executablePath }).detect()).resolves.toEqual({
      runtimeId: 'agy', available: false, reason: 'agy CLI --version exited with code 2.',
    });
  });

  it.each(['', 'Usage: agy'])('rejects unrecognized version output %j', async output => {
    const executablePath = await createCLI(`process.stdout.write(${JSON.stringify(output)});`);

    await expect(createAgyRuntime({ executablePath }).detect()).resolves.toEqual({
      runtimeId: 'agy', available: false, reason: 'agy CLI --version did not return a recognized version.',
    });
  });

  it('terminates a stalled probe so runtime discovery can finish', async () => {
    const executablePath = await createCLI('setInterval(() => {}, 1000);');

    await expect(createAgyRuntime({ executablePath, probeTimeoutMs: 100 }).detect()).resolves.toEqual({
      runtimeId: 'agy', available: false, reason: 'agy CLI --version timed out after 100 ms.',
    });
  });

  it('bounds output from the version command', async () => {
    const executablePath = await createCLI("process.stdout.write('x'.repeat(100_000));");

    await expect(createAgyRuntime({ executablePath }).detect()).resolves.toEqual({
      runtimeId: 'agy', available: false, reason: 'agy CLI --version exceeded the output limit.',
    });
  });

  it('reads CLI model names while ignoring progress lines and duplicates', () => {
    expect(parseAgyModels('Fetching available models...\ngemini-high\tGemini High\ngemini-low\tGemini Low\ngemini-high\tDuplicate\n')).toEqual([
      { id: 'default', label: 'Default (CLI config)' },
      { id: 'gemini-high', label: 'Gemini High' },
      { id: 'gemini-low', label: 'Gemini Low' },
    ]);
  });
});
