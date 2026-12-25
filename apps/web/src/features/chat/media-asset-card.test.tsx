// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { MediaTaskRecord } from '@galacean/artis-app-protocol';
import { MediaAssetCard } from './media-asset-card';
import { RegenerateAssetButton } from './regenerate-asset-button';
import { uiArtifactRegeneration } from '../plugins/design-regeneration';
import { exportRegeneration, mediaRegeneration } from './model/asset-regeneration';

describe('MediaAssetCard', () => {
  it('uses the shared asset name and regenerates from the complete original task', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const task: MediaTaskRecord = {
      id: 'media-1', projectId: 'project-1', clientRequestId: 'request-1', status: 'done',
      surface: 'image', providerId: 'custom-image', model: 'image-model',
      request: { prompt: 'A coffee poster', assetName: '低糖咖啡新品主视觉' }, progress: [],
      file: { path: 'artis-resource:89d8926f2d83628bf3bbf88cf255a541aa69a5c531cb56077a15e9f4d7190425.png', mimeType: 'image/png', size: 1024 },
      startedAt: '2026-10-23T00:00:00.000Z', endedAt: '2026-10-23T00:00:01.000Z',
      createdAt: '2026-10-23T00:00:00.000Z', updatedAt: '2026-10-23T00:00:01.000Z',
    };

    const onRegenerate = vi.fn(async () => {});

    act(() => root.render(<MediaAssetCard task={task} onRegenerate={onRegenerate} />));

    expect(host.querySelector('.media-asset-meta strong')?.textContent).toBe('低糖咖啡新品主视觉');
    expect(host.querySelector('.media-asset-meta strong')?.getAttribute('title')).toBe('低糖咖啡新品主视觉');
    expect(host.querySelector('.media-asset-meta small')?.textContent).toMatch(/1 KB · image-model$/);
    expect(host.querySelector('a')?.getAttribute('aria-label')).toBe('打开低糖咖啡新品主视觉');
    expect(host.querySelector('a')?.getAttribute('data-tooltip')).toBe('打开资源');
    expect(host.textContent).not.toContain('task-123.png');
    expect(host.querySelector('a')?.previousElementSibling?.querySelector('button')?.getAttribute('data-tooltip')).toBe('重新生成');
    await act(async () => host.querySelector<HTMLButtonElement>('button')?.click());
    expect(onRegenerate).toHaveBeenCalledExactlyOnceWith(task);
    act(() => root.render(<MediaAssetCard task={{ ...task, surface: 'video' }} />));
    expect(host.querySelector('.media-asset-meta small')?.textContent).toMatch(/1 KB · image-model$/);
    const regeneration = mediaRegeneration({ ...task, surface: 'video', request: {
      ...task.request, inputAssetPaths: ['artis-resource:7fe8a18692f331e6a9756b2a4ea5c18aa3f9d5688c3218e530054c705e9ea023.png'], maskAssetPath: 'artis-resource:30645e7f0f0b62d2b60e79b2e85077e45c41e256fdf73855f75b1c274a674ef9.png', options: { duration: 5 },
    } });

    expect(regeneration.task).toEqual({ kind: 'plugin', pluginId: 'media-generation', action: 'regenerate', input: { taskId: task.id } });
    expect(regeneration.message).toBe('请重新生成“低糖咖啡新品主视觉”。');
    act(() => root.unmount());
  });

  it('blocks duplicate clicks and reports failures without unhandled rejections', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    let rejectGeneration: (error: Error) => void = () => {};
    const onRegenerate = vi.fn(() => new Promise<void>((_resolve, reject) => { rejectGeneration = reject; }));

    act(() => root.render(<RegenerateAssetButton name='海报' onRegenerate={onRegenerate} />));
    act(() => {
      host.querySelector('button')?.click();
      host.querySelector('button')?.click();
    });
    expect(onRegenerate).toHaveBeenCalledOnce();
    expect(host.querySelector('button')?.disabled).toBe(true);
    await act(async () => { rejectGeneration(new Error('服务暂不可用')); });
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('服务暂不可用');
    expect(host.querySelector('button')?.disabled).toBe(false);
    act(() => root.render(<RegenerateAssetButton name='海报' disabled onRegenerate={onRegenerate} />));
    act(() => host.querySelector('button')?.click());
    expect(onRegenerate).toHaveBeenCalledOnce();
    act(() => root.unmount());
  });

  it('keeps export regeneration details out of the visible message', () => {
    const regeneration = exportRegeneration('Layers.psd', { format: 'psd', itemIds: ['layer-1', 'layer-2'] });

    expect(regeneration.message).toBe('请重新导出“Layers.psd”。');
    expect(regeneration.task).toEqual({ kind: 'agent', regenerateExport: { format: 'psd', itemIds: ['layer-1', 'layer-2'] } });
  });

  it.each(['html', 'design-system', 'image'] as const)('regenerates %s with the source artifact and a new variant', kind => {
    const regeneration = uiArtifactRegeneration({ id: 'artifact-1', revision: 3, contentHash: 'a'.repeat(64), kind, renderer: kind, title: '咖啡品牌' }, { width: 390, height: 844 }, 'workflow-1');

    expect(regeneration.task).toEqual({ kind: 'plugin', pluginId: 'ui-design', action: 'create', input: {
      output: kind, device: 'mobile', viewport: { width: 390, height: 844 }, targetArtifact: { id: 'artifact-1', revision: 3 }, sourceWorkflowId: 'workflow-1',
      revisionMode: 'new-variant', referenceArtifactIds: ['artifact-1'],
    } });
    expect(regeneration.message).toBe('请重新生成“咖啡品牌”。');
  });
});
