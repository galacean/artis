import { describe, it, expect } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { parseCreateRunRequest } from '@galacean/artis-app-protocol';
import { MAX_UI_REFERENCE_ARTIFACTS, MAX_UI_REFERENCE_ASSETS, parseUIDesignRequest } from '../src/ui-design/protocol.js';

describe('UI design plugin requests', () => {
  it('validates explicit UI create and resume tasks', () => {
    const request = {
      protocolVersion: PROTOCOL_VERSION,
      projectId: 'project-1',
      conversationId: 'session-1',
      clientRequestId: 'request-ui',
      message: 'Build a mobile prototype.',
      runtimeId: 'codex',
      agentId: 'plugin',
      task: {
        kind: 'plugin', pluginId: 'ui-design', action: 'create', input: {
          output: 'html',
          device: 'mobile',
          viewport: { width: 390, height: 844 },
          targetArtifact: { id: 'artifact-source-1', revision: 2 },
          sourceWorkflowId: 'workflow-source-1',
          designSystem: { id: 'builtin:linear', revision: 1, contentHash: 'b'.repeat(64) },
        },
      },
      canvasRevision: 2,
      canvasVersion: 1,
      canvasContentHash: 'a'.repeat(64),
      canvasSnapshot: {
        protocolVersion: PROTOCOL_VERSION, canvasRevision: 2, snapshotId: 'snapshot-2', capturedAt: '2026-08-27T00:00:00.000Z',
        document: { elements: [] }, selection: { selectedIds: [] }, viewport: { zoom: 1, x: 0, y: 0 },
        capabilities: { commands: [], readOnly: false, maxCommands: 1 },
      },
    };

    expect(parseCreateRunRequest(request)).toEqual(request);
    expect(parseCreateRunRequest({
      ...request,
      agentId: 'agent',
      task: { kind: 'agent', regenerateExport: { format: 'psd', itemIds: ['item-1'] } },
    }).task).toEqual({ kind: 'agent', regenerateExport: { format: 'psd', itemIds: ['item-1'] } });
    expect(() => parseCreateRunRequest({
      ...request,
      agentId: 'agent',
      task: { kind: 'agent', regenerateMediaTaskId: 'media-1', regenerateExport: { format: 'psd', itemIds: ['item-1'] } },
    })).toThrow();
    const uiRequest = {
      ...request.task.input,
      referenceArtifactIds: Array.from({ length: MAX_UI_REFERENCE_ARTIFACTS }, (_, index) => `artifact-${index}`),
    };

    expect(parseUIDesignRequest(uiRequest)).toEqual(uiRequest);
    expect(parseCreateRunRequest({ ...request, task: { ...request.task, input: uiRequest } }).task).toMatchObject({ input: uiRequest });
    const assetRequest = {
      ...uiRequest,
      referenceAssetPaths: Array.from({ length: MAX_UI_REFERENCE_ASSETS }, (_, index) => `artis-resource:${String(index).padStart(64, '0')}.png`),
    };

    expect(parseUIDesignRequest(assetRequest)).toEqual(assetRequest);
    expect(parseCreateRunRequest({ ...request, task: { ...request.task, input: assetRequest } }).task).toMatchObject({ input: assetRequest });
    for (const referenceAssetPaths of [
      [...assetRequest.referenceAssetPaths, 'artis-resource:7bcc569ac41dd8dbd2ef3895aee26eb7e62d759054d15d4f737ab0936c1b8cab.png'],
      ['artis-resource:1680bd076fe2010bbf59abc7ec156fe0b001db19d5e94b0b8d203bfd1b33b4da.png', 'artis-resource:1680bd076fe2010bbf59abc7ec156fe0b001db19d5e94b0b8d203bfd1b33b4da.png'],
      ['references/not-a-resource.png'],
    ]) {
      expect(() => parseUIDesignRequest({ ...assetRequest, referenceAssetPaths })).toThrow();
      expect(() => parseCreateRunRequest({ ...request, task: { ...request.task, request: { ...assetRequest, referenceAssetPaths } } })).toThrow();
    }
    expect(() => parseUIDesignRequest({ ...uiRequest, output: 'image', referenceAssetPaths: ['artis-resource:2d2ba0ff7ced5b350538382522d2c746edda8f2cd06563e7c01e5cdff8bb6d89.png'] })).toThrow();
    for (const referenceArtifactIds of [
      [...uiRequest.referenceArtifactIds, 'artifact-extra'],
      ['duplicate', 'duplicate'],
      ['../unsafe'],
    ]) {
      expect(() => parseUIDesignRequest({ ...uiRequest, referenceArtifactIds })).toThrow();
      expect(() => parseCreateRunRequest({ ...request, task: { ...request.task, request: { ...uiRequest, referenceArtifactIds } } })).toThrow();
    }
    expect(parseCreateRunRequest({ ...request, agentId: 'agent' })).toMatchObject({
      agentId: 'agent',
      runtimeId: 'codex',
      task: { kind: 'plugin', pluginId: 'ui-design', action: 'create' },
    });
    expect(parseCreateRunRequest({
      ...request,
      task: { kind: 'plugin', pluginId: 'ui-design', action: 'resume', input: { workflowId: 'workflow-1' } },
    }).task).toEqual({ kind: 'plugin', pluginId: 'ui-design', action: 'resume', input: { workflowId: 'workflow-1' } });
    expect(() => parseCreateRunRequest({
      ...request,
      task: { ...request.task, request: { output: 'html', device: 'mobile', viewport: { width: 0, height: 844 } } },
    })).toThrow('CreateRunRequest');
    expect(() => parseCreateRunRequest({
      ...request,
      task: { kind: 'plugin', pluginId: 'ui-design', action: 'resume', input: null },
    })).toThrow('CreateRunRequest');
  });
});
