import { describe, expect, it } from 'vitest';
import { createConversationTask, createUIDesignRequest } from '../src/ui-design/web/request';

describe('conversation UI preferences', () => {
  it('keeps UI mode conversational and preserves selected defaults without revision commands', () => {
    const designSystem = { id: 'builtin:artis-standard', revision: 1, contentHash: 'a'.repeat(64) };
    const request = createUIDesignRequest({ output: 'html', device: 'mobile', designSystem });
    const task = createConversationTask({ ...request, targetArtifact: { id: 'existing', revision: 2 } } as typeof request);

    expect(task).toEqual({ kind: 'agent', pluginPreferences: { 'ui-design': {
      output: 'html', device: 'mobile', viewport: { width: 390, height: 844 }, designSystem,
    } } });
    expect(createConversationTask()).toEqual({ kind: 'agent' });
  });
});
