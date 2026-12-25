import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { hashRuntimeContext } from '@galacean/artis-app-server/runtime';

export async function resolveCodexProviderIdentity (
  executablePath: string,
  environment: NodeJS.ProcessEnv,
): Promise<string> {
  const codexHome = environment.CODEX_HOME ?? path.join(environment.HOME ?? homedir(), '.codex');
  const configuration = await readFile(path.join(codexHome, 'config.toml'), 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') { return ''; }
    throw error;
  });

  // Include config changes without retaining or exposing credentials/config text.
  return `codex-cli-${hashRuntimeContext({ executablePath, codexHome, configuration, baseUrl: environment.OPENAI_BASE_URL })}`;
}
