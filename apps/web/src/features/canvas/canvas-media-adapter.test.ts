import { describe, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import { ArtisItemType } from '@galacean/artis';
import type { SpriteItemSchema } from '@galacean/artis';
import { executeImageExpandTask, waitForMediaTask } from './canvas-media-task-adapter';
import { buildImageExpandImportInput } from './canvas-media-output-adapter';
import { ProjectGoneError } from '../../shared/project-gone';

function task (status: 'queued' | 'running' | 'done', message: string, percent?: number) {
  return {
    id: 'task-1', projectId: 'project', clientRequestId: 'request', status, surface: 'image' as const,
    providerId: 'custom-image' as const, model: 'inpaint', request: { prompt: 'extend' },
    progress: [{ stage: 'running' as const, occurredAt: new Date().toISOString(), message, ...(percent === undefined ? {} : { percent }) }],
    startedAt: new Date().toISOString(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
}

describe('canvas media adapters', () => {
  it('stops polling when the task project is gone and passes project context', async () => {
    const client = {
      waitMediaTask: vi.fn().mockRejectedValue(new ProjectGoneError('project-1')),
      cancelMediaTask: vi.fn().mockResolvedValue(undefined),
    };

    await expect(waitForMediaTask(client, 'task-1', new AbortController().signal, undefined, 'project-1')).rejects.toBeInstanceOf(ProjectGoneError);
    expect(client.waitMediaTask).toHaveBeenCalledOnce();
    expect(client.waitMediaTask).toHaveBeenCalledWith('task-1', 'project-1');
  });

  it('does not submit a paid task if cancellation arrives while uploads finish', async () => {
    const controller = new AbortController();
    const client = {
      uploadProjectBinaryAsset: vi.fn(async () => {
        controller.abort();

        return { protocolVersion: PROTOCOL_VERSION, asset: { path: 'artis-resource:6667d464d24101b21fd41c934e22242f79a4fb8c2cc5328d0fef937d2749f0dc.png', fileName: 'input.png', mimeType: 'image/png', size: 1 } };
      }),
      createMediaTask: vi.fn(async () => ({ task: task('queued', 'Queued') })),
      waitMediaTask: vi.fn(async () => ({ task: task('done', 'Done') })),
      cancelMediaTask: vi.fn(async () => {}),
    };
    const file = new File([], 'input.png');

    await expect(executeImageExpandTask({ client, projectId: 'project', sourceFile: file, maskFile: file, clientRequestId: 'request',
      providerId: 'custom-image', model: 'configured-model', prompt: 'Expand', providerSize: '1024x1024', signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(client.createMediaTask).not.toHaveBeenCalled();
  });

  it('reports queued/running/terminal progress while executing a task', async () => {
    const updates = [] as string[];
    const queued = task('queued', '排队中');
    const running = task('running', '生成中', 50);
    const done = task('done', '完成', 100);
    const waitMediaTask = vi.fn()
      .mockResolvedValueOnce({ task: running })
      .mockResolvedValueOnce({ task: done });
    const client = {
      uploadProjectBinaryAsset: vi.fn().mockResolvedValue({ asset: { path: 'artis-resource:6667d464d24101b21fd41c934e22242f79a4fb8c2cc5328d0fef937d2749f0dc.png' } }),
      createMediaTask: vi.fn().mockResolvedValue({ task: queued }),
      waitMediaTask,
      cancelMediaTask: vi.fn().mockResolvedValue({}),
    };
    const file = new File(['png'], 'input.png', { type: 'image/png' });
    const result = await executeImageExpandTask({
      client,
      projectId: 'project',
      sourceFile: file,
      maskFile: file,
      clientRequestId: 'request',
      providerId: 'custom-image',
      model: 'inpaint',
      prompt: 'extend',
      providerSize: '1024x1024',
      signal: new AbortController().signal,
      onProgress: current => updates.push(`${current.status}:${current.progress.at(-1)?.message}`),
    });

    expect(result.status).toBe('done');
    expect(updates).toEqual(['queued:排队中', 'running:生成中', 'done:完成']);
    expect(client.createMediaTask).toHaveBeenCalledWith('project', expect.objectContaining({ protocolVersion: PROTOCOL_VERSION, maskAssetPath: 'artis-resource:6667d464d24101b21fd41c934e22242f79a4fb8c2cc5328d0fef937d2749f0dc.png' }));
  });

  it('uses the generated raster size and aligns its center to the expansion margins', () => {
    const source: SpriteItemSchema = {
      type: ArtisItemType.SPRITE,
      id: 'source',
      name: '原图',
      parentId: 'frame',
      property: {
        image: 'artis-resource:08538fa514697d29173eb7b7e9980939c4a4400d6707f6b646b2cfa93e2d949c.png', width: 100, height: 50, position: [10, 20], rotation: 90, scale: [2, 3],
        colorAdjustment: { hue: 1, saturation: 2, brightness: 3, contrast: 4 },
      },
    };
    const input = buildImageExpandImportInput({
      source,
      generatedUrl: 'artis-resource:b66695ca5cd7c4d86eb0991b2085bb39aaac054b40f243335ae062ff2156c4dd.png',
      output: { kind: 'image', assetPath: 'artis-resource:b66695ca5cd7c4d86eb0991b2085bb39aaac054b40f243335ae062ff2156c4dd.png', width: 140, height: 90 },
      margins: { left: 20, top: 20, right: 20, bottom: 20 },
      generatedSize: { width: 1024, height: 1024 },
      sourceItemId: 'source', taskId: 'task-1',
    });

    expect(input).toMatchObject({ kind: 'image', placement: { mode: 'preserve' }, schema: { parentId: 'frame', property: { width: 1024, height: 1024, position: [10, 20], sizeMode: 'fixed' } } });
    expect(input.schema?.property).not.toHaveProperty('image');
  });

  it('does not stretch a square provider result into a non-square expansion box', () => {
    const source: SpriteItemSchema = {
      type: ArtisItemType.SPRITE,
      id: 'source',
      property: { image: 'artis-resource:08538fa514697d29173eb7b7e9980939c4a4400d6707f6b646b2cfa93e2d949c.png', width: 2048, height: 2048, position: [100, 200], scale: [1, 1] },
    };
    const input = buildImageExpandImportInput({
      source,
      generatedUrl: 'artis-resource:b66695ca5cd7c4d86eb0991b2085bb39aaac054b40f243335ae062ff2156c4dd.png',
      output: { kind: 'image', assetPath: 'artis-resource:b66695ca5cd7c4d86eb0991b2085bb39aaac054b40f243335ae062ff2156c4dd.png', width: 2698, height: 2252 },
      margins: { left: 318, top: 204, right: 332, bottom: 0 },
      generatedSize: { width: 1024, height: 1024 },
      sourceItemId: 'source', taskId: 'task-1',
    });

    expect(input.schema?.property).toMatchObject({ width: 1024, height: 1024, position: [107, 98] });
  });
});
