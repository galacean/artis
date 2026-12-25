import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { AgentRuntimeAvailability, AgentRuntimeModelOption } from '@galacean/artis-app-protocol';
import { manifest } from './manifest.js';

const execute = promisify(execFile);
const VERSION_PATTERN = /^(?:agy(?:\s+version)?\s+)?v?(\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?)$/i;
const DEFAULT_MODEL = { id: 'default', label: 'Default (CLI config)' };

export function parseAgyModels (output: string): AgentRuntimeModelOption[] {
  const models: AgentRuntimeModelOption[] = [DEFAULT_MODEL];
  const seen = new Set(['default']);

  for (const line of output.split('\n')) {
    const match = /^(\S+)\t(.+)$/.exec(line.trim());

    if (match && !seen.has(match[1])) {
      seen.add(match[1]);
      models.push({ id: match[1], label: match[2].trim() });
    }
  }

  return models;
}

export async function probeAgy (executablePath: string, environment: NodeJS.ProcessEnv, timeout = 5_000): Promise<AgentRuntimeAvailability> {
  let version: string | undefined;

  try {
    const { stdout, stderr } = await execute(executablePath, ['--version'], {
      env: environment, timeout, killSignal: 'SIGKILL', maxBuffer: 8_192, encoding: 'utf8', windowsHide: true,
    });

    version = `${stdout}\n${stderr}`.split('\n').map(line => VERSION_PATTERN.exec(line.trim())?.[1]).find(Boolean);
    if (version === undefined || version.length === 0) {
      return { runtimeId: manifest.descriptor.id, available: false, reason: 'agy CLI --version did not return a recognized version.' };
    }
  } catch (value) {
    const error = value as Error & { code?: string | number; killed?: boolean };
    const reason = error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
      ? 'agy CLI --version exceeded the output limit.'
      : error.killed === true ? `agy CLI --version timed out after ${timeout} ms.`
        : typeof error.code === 'number' ? `agy CLI --version exited with code ${error.code}.`
          : `Could not start agy CLI: ${error.message}`;

    return { runtimeId: manifest.descriptor.id, available: false, reason };
  }
  try {
    const { stdout, stderr } = await execute(executablePath, ['acp', '--help'], {
      env: environment, timeout, killSignal: 'SIGKILL', maxBuffer: 16_384, encoding: 'utf8', windowsHide: true,
    });
    const help = `${stdout}\n${stderr}`;

    if (!/\bagy\s+acp\b/i.test(help) || !/(?:^|\s)--sandbox(?:\s|=|$)/m.test(help)) {
      return { runtimeId: manifest.descriptor.id, available: false, version, reason: 'agy ACP with --sandbox is required. Update the agy CLI and retry.' };
    }
  } catch {
    return { runtimeId: manifest.descriptor.id, available: false, version, reason: 'Could not verify agy ACP --sandbox support. Check the CLI installation and retry.' };
  }

  return { runtimeId: manifest.descriptor.id, available: true, version };
}

export async function listAgyModels (executablePath: string, environment: NodeJS.ProcessEnv, timeout = 5_000): Promise<Pick<AgentRuntimeAvailability, 'models' | 'modelsSource'>> {
  let models: AgentRuntimeModelOption[] = [DEFAULT_MODEL];

  try {
    const { stdout } = await execute(executablePath, ['models'], {
      env: environment, timeout, killSignal: 'SIGKILL', maxBuffer: 256_000, encoding: 'utf8', windowsHide: true,
    });

    models = parseAgyModels(stdout);
  } catch {
    // Model discovery can fail independently of an invocable, configured CLI.
  }

  return { models, modelsSource: models.length > 1 ? 'live' : 'fallback' };
}
