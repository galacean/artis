import express from 'express';
import type { ErrorRequestHandler } from 'express';
import { expect, it, vi } from 'vitest';
import { createRunsRouter } from '../../src/routes/runs.js';
import type { RunService } from '../../src/runs/run-service.js';
import type { ProjectStore } from '../../src/storage/project-store.js';

const snapshot = { canvasRevision: 2, snapshotId: 'snapshot-2' };
const asset = { path: `artis-resource:${'a'.repeat(64)}.psd`, fileName: 'Layers.psd', mimeType: 'application/vnd.adobe.photoshop', size: 32 };

it.each([
  { route: 'canvas-render', method: 'submitCanvasRenderResult', result: { ...snapshot, requestId: 'render-1', assetPath: `artis-preview:${'b'.repeat(64)}` }, unsafe: { assetPath: '../secret.png' } },
  { route: 'canvas-export', method: 'submitCanvasExportResult', result: { ...snapshot, requestId: 'export-1', asset }, unsafe: { asset: { ...asset, path: '../secret.psd' } } },
] as const)('$route validates result identity, shape and resource paths before forwarding', async ({ route, method, result, unsafe }) => {
  const submit = vi.fn(async () => ({ runId: 'run-1', status: 'running' }));
  const app = express();

  app.use(express.json());
  app.use(createRunsRouter({ [method]: submit } as unknown as RunService, { get: () => ({}) } as unknown as ProjectStore));
  const onError: ErrorRequestHandler = (error, _request, response, _next) => {
    response.status(error.statusCode ?? 500).json({ code: error.code ?? 'INTERNAL_ERROR' });
  };

  app.use(onError);
  const server = app.listen(0, '127.0.0.1');

  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address();

  if (!address || typeof address === 'string') { throw new Error('Canvas result fixture did not bind.'); }
  const post = (requestId: string, bodyResult: Record<string, unknown>) => fetch(`http://127.0.0.1:${address.port}/v1/runs/run-1/${route}/${requestId}/result`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ protocolVersion: 1, conversationId: 'session-1', result: bodyResult }),
  });

  try {
    expect((await post(result.requestId, result)).status).toBe(200);
    expect(submit).toHaveBeenCalledExactlyOnceWith('run-1', 'session-1', result);
    for (const [requestId, invalid] of [
      ['other', result],
      [result.requestId, { ...result, ...unsafe }],
      [result.requestId, { ...result, errorCode: 'CAPTURE_FAILED' }],
      [result.requestId, { ...snapshot, requestId: result.requestId }],
    ] as const) {
      expect((await post(requestId, invalid)).status).toBe(400);
    }
    expect(submit).toHaveBeenCalledOnce();
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
