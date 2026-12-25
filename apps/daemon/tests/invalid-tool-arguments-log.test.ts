import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createInvalidToolArgumentsLogWriter } from '@galacean/artis-app-server/runtimes/invalid-tool-arguments-log';

describe('invalid tool argument diagnostic log', () => {
  it('appends private JSONL diagnostics without changing their raw arguments', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'artis-tool-argument-log-'));

    try {
      const writeDiagnostic = createInvalidToolArgumentsLogWriter(directory);
      const first = {
        runId: 'run-1', model: 'configured-model', toolName: 'interaction_request',
        argumentBytes: 12, argumentChunks: 3, rawArguments: '{"request":',
      };
      const second = { ...first, runId: 'run-2', rawArguments: '{"request":}' };

      await Promise.all([writeDiagnostic(first), writeDiagnostic(second)]);

      const logPath = path.join(directory, 'invalid-tool-arguments.jsonl');
      const entries = (await readFile(logPath, 'utf8')).trim().split('\n').map(line => JSON.parse(line) as Record<string, unknown>);
      const metadata = await stat(logPath);

      expect(entries).toHaveLength(2);
      expect(entries).toEqual(expect.arrayContaining([
        expect.objectContaining({ ...first, recordedAt: expect.any(String) }),
        expect.objectContaining({ ...second, recordedAt: expect.any(String) }),
      ]));
      expect(metadata.mode & 0o777).toBe(0o600);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
