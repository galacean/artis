import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveAgentDataDirectory } from '../../src/storage/data-directory.js';

describe('resolveAgentDataDirectory', () => {
  it('uses the project .aa directory by default', () => {
    const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

    expect(resolveAgentDataDirectory({})).toBe(path.join(projectRoot, '.aa'));
  });

  it('supports an explicit isolated data directory', () => {
    expect(resolveAgentDataDirectory({ ARTIS_AGENT_DATA_DIR: '/tmp/artis-agent-test' })).toBe('/tmp/artis-agent-test');
  });
});
