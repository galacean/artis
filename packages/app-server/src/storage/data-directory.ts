import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function resolveAgentDataDirectory (environment: NodeJS.ProcessEnv = process.env): string {
  return environment.ARTIS_AGENT_DATA_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..', '.aa');
}
