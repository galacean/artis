// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectListState } from '../projects';
import { takePendingLaunch } from '../session';
import { useLaunchProject } from './use-launch-project';

const { uploadAttachments } = vi.hoisted(() => ({ uploadAttachments: vi.fn() }));

vi.mock('../../shared/upload-attachments', () => ({ uploadAttachments }));

describe('useLaunchProject', () => {
  let root: Root;
  let container: HTMLDivElement;
  let launch: ReturnType<typeof useLaunchProject>;

  function Harness ({ projectList, onOpenProject }: { projectList: Pick<ProjectListState, 'create' | 'remove'>; onOpenProject: (projectId: string) => void }) {
    launch = useLaunchProject(projectList, onOpenProject);

    return null;
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    sessionStorage.clear();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    uploadAttachments.mockReset();
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('creates, uploads, stores the handoff, then navigates', async () => {
    const project = { titleSource: 'user' as const, id: 'project-1', title: 'Create a landing pag', createdAt: '', updatedAt: '', canvasVersion: 0 };
    const create = vi.fn(async () => project);
    const remove = vi.fn(async () => {});
    const onOpenProject = vi.fn();
    const attachments = [{ path: 'image/a.png', fileName: 'a.png', mimeType: 'image/png', size: 12 }];

    uploadAttachments.mockResolvedValue(attachments);
    await act(async () => { root.render(<Harness projectList={{ create, remove }} onOpenProject={onOpenProject} />); });
    await act(async () => { await launch('  Create a landing page  ', [], 'agent'); });

    expect(create).toHaveBeenCalledWith({ titleSource: 'prompt', title: 'Create a landing pag' });
    expect(uploadAttachments).toHaveBeenCalledWith(expect.anything(), 'project-1', []);
    expect(takePendingLaunch('project-1')).toEqual({ message: 'Create a landing page', attachments, agentId: 'agent' });
    expect(onOpenProject).toHaveBeenCalledWith('project-1');
  });

  it('removes a created project when attachment upload fails', async () => {
    const project = { titleSource: 'user' as const, id: 'project-2', title: 'Prompt', createdAt: '', updatedAt: '', canvasVersion: 0 };
    const create = vi.fn(async () => project);
    const remove = vi.fn(async () => {});
    const onOpenProject = vi.fn();

    uploadAttachments.mockRejectedValue(new Error('upload failed'));
    await act(async () => { root.render(<Harness projectList={{ create, remove }} onOpenProject={onOpenProject} />); });
    await expect(launch('Prompt', [], 'agent')).rejects.toThrow('upload failed');
    expect(remove).toHaveBeenCalledWith('project-2');
    expect(onOpenProject).not.toHaveBeenCalled();
    expect(takePendingLaunch('project-2')).toBeUndefined();
  });
});
