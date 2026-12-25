// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessageRecord } from '@galacean/artis-app-protocol';
import { UIDesignClient } from '@galacean/artis-plugins/web';
import { useUIDesign } from './use-ui-design';

const artifact = {
  id: 'artifact-image', revision: 1, contentHash: 'a'.repeat(64),
  kind: 'image' as const, renderer: 'image' as const, title: 'Welcome',
};
const messages: ChatMessageRecord[] = [{
  id: 'message-1', conversationId: 'conversation-1', role: 'assistant', content: '', position: 1,
  createdAt: '2026-10-21T00:00:00.000Z', updatedAt: '2026-10-21T00:00:00.000Z',
  events: [{
    protocolVersion: 1, runId: 'run-1', eventId: 1, occurredAt: '2026-10-21T00:00:00.000Z',
    type: 'agent', payload: { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'ui-image', artifact, artifactRef: { id: artifact.id, revision: artifact.revision, contentHash: artifact.contentHash },
      logicalViewport: { width: 390, height: 844 }, status: 'planned',
    } },
  }],
}];

describe('useUIDesign image publication', () => {
  let root: Root;
  let container: HTMLDivElement;
  const attachUIArtifact = vi.fn(async () => 'image-1');
  const removeUIDraftCard = vi.fn();
  const syncUIDraftPreview = vi.fn();

  function Harness ({ ready, content = '', records = messages }: { ready: boolean; content?: string; records?: ChatMessageRecord[] }) {
    const canvas = {
      status: ready ? 'ready' : 'initializing', attachUIArtifact, removeUIDraftCard, syncUIDraftPreview,
    } as Parameters<typeof useUIDesign>[3];

    useUIDesign('project-1', 'conversation-1', records.map(record => ({ ...record, content })), canvas);

    return null;
  }

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    vi.spyOn(UIDesignClient.prototype, 'getUIProjectContext').mockResolvedValue({
      protocolVersion: 1, designSystems: [],
      config: { schemaVersion: 1, configVersion: 0, defaults: { output: 'image', device: 'mobile' } },
    });
    vi.spyOn(UIDesignClient.prototype, 'getUIRecoverableWorkflows').mockResolvedValue({ protocolVersion: 1, workflows: [], discardedWorkflowIds: [] });
    vi.spyOn(UIDesignClient.prototype, 'getUIDraftPreview').mockRejectedValue(new Error('Images have no HTML draft'));
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    container.remove();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps only explicit overrides for the pending request and follows refreshed defaults for the rest', async () => {
    let state!: ReturnType<typeof useUIDesign>;
    const Design = ({ conversation }: { conversation: string }) => {
      state = useUIDesign('project-1', conversation, [], { status: 'initializing' });

      return null;
    };

    await act(async () => root.render(<Design conversation='one' />));
    expect(state.draft).toMatchObject({ output: 'image', device: 'mobile' });
    act(() => state.changeDraft({ ...state.draft, device: 'desktop', viewport: { width: 1440, height: 900 } }));
    expect(state.draft.device).toBe('desktop');
    vi.mocked(UIDesignClient.prototype.getUIProjectContext).mockResolvedValue({
      protocolVersion: 1, designSystems: [],
      config: { schemaVersion: 1, configVersion: 1, defaults: { output: 'html', device: 'mobile' } },
    });
    await act(async () => root.render(<Design conversation='two' />));
    expect(state.draft).toMatchObject({ output: 'html', device: 'mobile' });
    expect(state.draft.viewport).toBeUndefined();
    act(() => state.changeDraft({ ...state.draft, device: 'desktop' }));
    act(() => state.resetDraft());
    expect(state.draft.device).toBe('mobile');
  });

  it('attaches the published image once when the canvas becomes ready without loading an HTML draft', async () => {
    await act(async () => { root.render(<Harness ready={false} />); });
    expect(attachUIArtifact).not.toHaveBeenCalled();
    await act(async () => { root.render(<Harness ready />); });
    expect(attachUIArtifact).toHaveBeenCalledExactlyOnceWith(artifact, { width: 390, height: 844 }, 'ui-image');
    expect(UIDesignClient.prototype.getUIDraftPreview).not.toHaveBeenCalled();
    expect(syncUIDraftPreview).not.toHaveBeenCalled();
    await act(async () => { root.render(<Harness ready content='Published' />); });
    expect(attachUIArtifact).toHaveBeenCalledTimes(1);
  });

  it('attaches every completed workflow in event order', async () => {
    const secondArtifact = { ...artifact, id: 'artifact-second', title: 'Second page' };
    const secondMessage: ChatMessageRecord = {
      ...messages[0],
      events: [{
        protocolVersion: 1, runId: 'run-2', eventId: 1, occurredAt: '2026-10-21T00:01:00.000Z',
        type: 'agent', payload: { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_artifact', summary: 'Design', data: { workflowId: 'ui-second', artifact: secondArtifact,
          artifactRef: { id: secondArtifact.id, revision: secondArtifact.revision, contentHash: secondArtifact.contentHash }, logicalViewport: { width: 390, height: 844 }, status: 'planned',
        } },
      }],
    };

    await act(async () => { root.render(<Harness ready records={[messages[0], secondMessage]} />); });

    expect(attachUIArtifact).toHaveBeenNthCalledWith(1, artifact, { width: 390, height: 844 }, 'ui-image');
    expect(attachUIArtifact).toHaveBeenNthCalledWith(2, secondArtifact, { width: 390, height: 844 }, 'ui-second');
  });

  it('retries an automatic artifact attachment once after a transient failure', async () => {
    attachUIArtifact.mockRejectedValueOnce(new Error('temporary canvas error'));

    await act(async () => { root.render(<Harness ready />); });

    expect(attachUIArtifact).toHaveBeenCalledTimes(2);
  });

  it('does not mount an empty HTML draft before its first chunk arrives', async () => {
    const draftMessage: ChatMessageRecord = {
      ...messages[0],
      events: [{
        protocolVersion: 1, runId: 'run-2', eventId: 1, occurredAt: '2026-10-21T00:00:00.000Z',
        type: 'agent', payload: { type: 'plugin' as const, pluginId: 'ui-design', version: 1, name: 'ui_draft', summary: 'Design', data: { workflowId: 'ui-html', draftRevision: 0, lastChunkIndex: -1, phase: 'streaming',
        } },
      }],
    };
    const preview = {
      protocolVersion: 1 as const, workflowId: 'ui-html', status: 'running' as const,
      stateVersion: 0, draftCursor: -1, logicalViewport: { width: 1440, height: 900 }, content: '',
    };

    vi.mocked(UIDesignClient.prototype.getUIDraftPreview).mockResolvedValue(preview);
    await act(async () => { root.render(<Harness ready records={[draftMessage]} />); });

    expect(UIDesignClient.prototype.getUIDraftPreview).not.toHaveBeenCalled();
    expect(syncUIDraftPreview).not.toHaveBeenCalled();
    expect(attachUIArtifact).not.toHaveBeenCalled();
  });
});
