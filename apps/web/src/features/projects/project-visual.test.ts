import { describe, expect, it } from 'vitest';
import { PROJECT_TONE_COUNT, projectVisual } from './project-visual';

describe('projectVisual', () => {
  it('derives a stable tone from the project id', () => {
    const first = projectVisual({ id: 'project-1' });

    expect(projectVisual({ id: 'project-1' }).tone).toBe(first.tone);
    expect(first.tone).toBeGreaterThanOrEqual(0);
    expect(first.tone).toBeLessThan(PROJECT_TONE_COUNT);
  });

  it('picks the icon from project content', () => {
    expect(projectVisual({ id: 'a' }).icon).toBe('inbox');
    expect(projectVisual({ id: 'a', conversationCount: 2 }).icon).toBe('comment');
    expect(projectVisual({ id: 'a', conversationCount: 2, canvasSavedAt: '2026-01-01T00:00:00.000Z' }).icon).toBe('layers');
  });
});
