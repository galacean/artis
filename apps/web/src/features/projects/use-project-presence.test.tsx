// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readBrowserPreferences, writeBrowserPreferences } from '../../shared/preferences-store';
import { takePendingLaunch, writePendingLaunch } from '../session';
import { reportProjectGone } from '../../shared/project-gone';
import { publishProjectEvent } from './project-events';
import { useProjectPresence } from './use-project-presence';
import type { ProjectPresence } from './use-project-presence';

describe('useProjectPresence', () => {
  let root: Root;
  let container: HTMLDivElement;
  let presence: ProjectPresence;

  function Harness () {
    presence = useProjectPresence('project-1');

    return null;
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    localStorage.clear();
    sessionStorage.clear();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  });

  it('clears only the gone project local state after a request reports deletion', async () => {
    writeBrowserPreferences({
      activeConversationByProject: { 'project-1': 'conversation-1', 'project-2': 'conversation-2' },
    });
    writePendingLaunch('project-1', { message: 'do not send', attachments: [], agentId: 'agent' });
    await act(async () => { root.render(<Harness />); });

    await act(async () => { reportProjectGone('project-1'); });

    expect(presence).toBe('gone');
    expect(readBrowserPreferences()).toMatchObject({
      activeConversationByProject: { 'project-2': 'conversation-2' },
    });
    expect(takePendingLaunch('project-1')).toBeUndefined();
  });

  it('enters gone when another tab broadcasts a project deletion', async () => {
    await act(async () => { root.render(<Harness />); });

    await act(async () => { publishProjectEvent({ type: 'deleted', projectId: 'project-1' }); });

    expect(presence).toBe('gone');
  });
});
