import { appendFile, chmod, mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { InvalidToolArgumentsDiagnostic } from './openai-runtime.js';

const MAX_LOG_BYTES = 10 * 1024 * 1024;

export function createInvalidToolArgumentsLogWriter (directory: string): (diagnostic: InvalidToolArgumentsDiagnostic) => Promise<void> {
  const filePath = path.join(directory, 'invalid-tool-arguments.jsonl');
  const rotatedPath = `${filePath}.1`;
  let pending = Promise.resolve();

  return diagnostic => {
    pending = pending.then(async () => {
      const line = Buffer.from(`${JSON.stringify({ recordedAt: new Date().toISOString(), ...diagnostic })}\n`);

      await mkdir(directory, { recursive: true, mode: 0o700 });
      let currentSize = 0;

      try {
        currentSize = (await stat(filePath)).size;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw error;
        }
      }
      if (currentSize + line.length > MAX_LOG_BYTES && currentSize > 0) {
        await rm(rotatedPath, { force: true });
        await rename(filePath, rotatedPath);
      }
      await appendFile(filePath, line, { mode: 0o600 });
      await chmod(filePath, 0o600);
    }).catch(error => {
      console.error(JSON.stringify({
        severity: 'error',
        event: 'openai.invalid_tool_arguments_log_failed',
        runId: diagnostic.runId,
        toolName: diagnostic.toolName,
        message: error instanceof Error ? error.message : 'Unable to write diagnostic log.',
      }));
    });

    return pending;
  };
}
