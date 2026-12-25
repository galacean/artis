import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectGoneError, reportProjectGone, subscribeProjectGone } from './project-gone';

describe('project gone signal', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reports the project id to current subscribers only', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeProjectGone(listener);

    reportProjectGone('project-1');
    unsubscribe();
    reportProjectGone('project-1');

    expect(listener).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledWith('project-1');
    expect(new ProjectGoneError('project-1')).toMatchObject({ name: 'ProjectGoneError', projectId: 'project-1' });
  });
});
