import { describe, expect, it } from 'vitest';
import { parseCreateProjectRequest, parseCreateConversationRequest, parseUpdateProjectRequest, parseUpdateConversationRequest } from '../src/validation/projects';

describe('title provenance requests', () => {
  it.each([parseCreateProjectRequest, parseCreateConversationRequest])('requires one explicit title representation', parse => {
    expect(parse({ protocolVersion: 1, titleSource: 'default', title: '' })).toEqual({ protocolVersion: 1, titleSource: 'default', title: '' });
    expect(parse({ protocolVersion: 1, title: ' Prompt ', titleSource: 'prompt' })).toMatchObject({ title: 'Prompt', titleSource: 'prompt' });
    for (const input of [
      { protocolVersion: 1 },
      { protocolVersion: 1, title: 'Old title-only request' },
      { protocolVersion: 1, titleSource: 'prompt' },
      { protocolVersion: 1, title: '   ', titleSource: 'user' },
      { protocolVersion: 1, title: 'Name', titleSource: 'default' },
    ]) {
      expect(() => parse(input)).toThrow();
    }
  });

  it('counts visible Unicode characters consistently when creating and renaming titles', () => {
    const title = '👨‍👩‍👧‍👦'.repeat(200);

    for (const parse of [parseCreateProjectRequest, parseCreateConversationRequest]) {
      expect(parse({ protocolVersion: 1, titleSource: 'prompt', title }).title).toBe(title);
      expect(() => parse({ protocolVersion: 1, titleSource: 'user', title: `${title}a` })).toThrow();
    }
    for (const parse of [parseUpdateProjectRequest, parseUpdateConversationRequest]) {
      expect(parse({ protocolVersion: 1, title }).title).toBe(title);
      expect(() => parse({ protocolVersion: 1, title: `${title}a` })).toThrow();
      expect(() => parse({ protocolVersion: 1, title, titleSource: 'default' })).toThrow();
    }
  });
});
