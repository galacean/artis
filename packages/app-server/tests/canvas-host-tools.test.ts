import { expect, it, vi } from 'vitest';
import { createCanvasHostTools } from '../src/runtimes/canvas-host-tools.js';

const context = { runId: 'run-owned', projectId: 'project-owned', scopes: ['canvas:inspect', 'canvas:render', 'canvas:export'] as const };
const snapshot = { canvasRevision: 2, snapshotId: 'snapshot-2' };
const render = { ...snapshot, requestId: 'render-1', assetPath: `artis-preview:${'a'.repeat(64)}` };
const exported = { ...snapshot, requestId: 'export-1', asset: { path: `artis-resource:${'b'.repeat(64)}.psd`, fileName: 'Layers.psd', mimeType: 'application/vnd.adobe.photoshop', size: 32 } };

function setup () {
  const runs = {
    assertToolRunActive: vi.fn(async () => {}),
    readCanvas: vi.fn().mockResolvedValue(snapshot),
    requestCanvasRender: vi.fn().mockResolvedValue(render),
    requestCanvasExport: vi.fn().mockResolvedValue(exported),
    getCanvasProposalSchema: vi.fn(),
    requestCanvasProposal: vi.fn(),
  };

  return { runs, registry: createCanvasHostTools({ runs, canvases: { inspect: vi.fn() } }) };
}

it.each([
  { name: 'canvas_snapshot', method: 'readCanvas', args: {}, request: { name: 'canvas_snapshot' }, result: snapshot },
  { name: 'canvas_render', method: 'requestCanvasRender', args: { itemIds: ['title'], time: 2 }, request: { itemIds: ['title'], time: 2 }, result: render },
  { name: 'canvas_export', method: 'requestCanvasExport', args: { format: 'psd', itemIds: ['group'] }, request: { format: 'psd', itemIds: ['group'] }, result: exported },
] as const)('$name uses the authorized Run and project, preserving the host result', async ({ name, method, args, request, result }) => {
  const { registry, runs } = setup();

  await expect(registry.execute(context, name, args)).resolves.toEqual(result);
  expect(runs.assertToolRunActive).toHaveBeenCalledWith(context.runId, context.projectId);
  expect(runs[method]).toHaveBeenCalledExactlyOnceWith(context.runId, context.projectId, { protocolVersion: 1, ...request });
});

it('rejects an invalid export before dispatching a host request', async () => {
  const { registry, runs } = setup();

  await expect(registry.execute(context, 'canvas_export', { format: 'exe', itemIds: ['group'] })).rejects.toThrow();
  expect(runs.requestCanvasExport).not.toHaveBeenCalled();
});
