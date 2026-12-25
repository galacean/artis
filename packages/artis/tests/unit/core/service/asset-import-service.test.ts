import { it, vi, expect, describe } from 'vitest';
import { AssetImportService } from '../../../../src/core/service';
import type { ArtisAssetImportProvider } from '../../../../src/core/types';

const file = (name: string) => ({ name }) as File;

function deferred<T> () {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(_resolve => {
    resolve = _resolve;
  });

  return { promise, resolve };
}

describe('AssetImportService', () => {
  it('为并发导入创建独立 generation、AbortSignal 和 Blob URL 生命周期', () => {
    const revoked: string[] = [];
    const service = new AssetImportService({
      createObjectURL: input => `blob:${input.name}`,
      revokeObjectURL: url => revoked.push(url),
    });
    const first = service.createSession();
    const second = service.createSession();

    expect(first.generation).toBe(1);
    expect(second.generation).toBe(2);
    expect(service.activeSessionCount).toBe(2);
    expect(first.createObjectURL(file('a.png'))).toBe('blob:a.png');
    expect(second.createObjectURL(file('b.mp4'))).toBe('blob:b.mp4');

    first.cancel();
    expect(first.signal.aborted).toBe(true);
    expect(second.signal.aborted).toBe(false);
    expect(revoked).toEqual(['blob:a.png']);
    expect(service.activeSessionCount).toBe(1);

    second.dispose();
    expect(revoked).toEqual(['blob:a.png', 'blob:b.mp4']);
    expect(service.activeSessionCount).toBe(0);
  });

  it('探测图片/视频尺寸并拒绝非正或非有限结果', async () => {
    const imageProbe = vi.fn(async (_url: string, _signal: AbortSignal) => ({ width: 640, height: 360 }));
    const videoProbe = vi.fn(async (_url: string, _signal: AbortSignal) => ({ width: 1920, height: 1080 }));
    const service = new AssetImportService({
      probeImageSize: imageProbe,
      probeVideoSize: videoProbe,
    });
    const session = service.createSession();

    await expect(session.probeSize('image', 'image.png')).resolves.toEqual({ width: 640, height: 360 });
    await expect(session.probeSize('video', 'video.mp4')).resolves.toEqual({ width: 1920, height: 1080 });
    expect(imageProbe.mock.calls[0][1]).toBe(session.signal);
    expect(videoProbe.mock.calls[0][1]).toBe(session.signal);

    const invalid = new AssetImportService({
      probeImageSize: async () => ({ width: 0, height: Number.NaN }),
    }).createSession();

    await expect(invalid.probeSize('image', 'broken.png')).rejects.toThrow('正有限数值');
  });

  it('协调 Effect prepare 并经统一 warning 回调发布降级信息', async () => {
    const prepared = file('prepared.ge');
    const warnings: string[] = [];
    const provider: ArtisAssetImportProvider = {
      uploadAsset: vi.fn(),
      prepareEffect: vi.fn(async () => ({
        file: prepared,
        size: { width: 800, height: 600 },
        warnings: ['unsupported particle', '', 'fallback material'],
      })),
    };
    const service = new AssetImportService({
      provider,
      emitWarning: info => warnings.push(`${info.itemId}:${info.message}`),
    });

    await expect(service.createSession().prepareEffect(file('source.aep'), 'effect-1')).resolves.toEqual({
      file: prepared,
      size: { width: 800, height: 600 },
      warnings: ['unsupported particle', 'fallback material'],
    });
    expect(warnings).toEqual([
      'effect-1:unsupported particle',
      'effect-1:fallback material',
    ]);
  });

  it('上传时透传 signal，并拦截 Provider 忽略取消后的晚到结果', async () => {
    let resolveUpload!: (value: { url: string }) => void;

    type UploadInput = Parameters<ArtisAssetImportProvider['uploadAsset']>[0]
    const upload = vi.fn((_input: UploadInput) => new Promise<{ url: string }>(resolve => {
      resolveUpload = resolve;
    }));
    const service = new AssetImportService({
      provider: { uploadAsset: upload },
    });
    const session = service.createSession();
    const result = session.uploadAsset('image', file('image.png'));

    expect(upload.mock.calls[0][0].signal).toBe(session.signal);
    session.cancel();
    resolveUpload({ url: 'https://cdn/image.png' });

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('跨 session 串行执行布局临界区，并向每个任务暴露当前 pending ID', async () => {
    const service = new AssetImportService();
    const firstSession = service.createSession();
    const secondSession = service.createSession();
    const gate = deferred<undefined>();
    const order: string[] = [];
    const contexts: string[][] = [];
    const first = firstSession.scheduleLayout('item-a', async context => {
      order.push('a:start');
      contexts.push(context.pendingIds);
      await gate.promise;
      order.push('a:commit');

      return [10, 20] as [number, number];
    });
    const second = secondSession.scheduleLayout('item-b', context => {
      order.push('b:commit');
      contexts.push(context.pendingIds);

      return [30, 40] as [number, number];
    });

    await Promise.resolve();
    expect(order).toEqual(['a:start']);
    gate.resolve(undefined);

    await expect(first).resolves.toEqual([10, 20]);
    await expect(second).resolves.toEqual([30, 40]);
    expect(order).toEqual(['a:start', 'a:commit', 'b:commit']);
    expect(contexts).toEqual([
      ['item-a', 'item-b'],
      ['item-b'],
    ]);

    firstSession.dispose();
    secondSession.dispose();
    service.dispose();
  });

  it('取消 session 会立即取消其排队布局任务，且不影响其他 session', async () => {
    const service = new AssetImportService();
    const firstSession = service.createSession();
    const queuedSession = service.createSession();
    const gate = deferred<undefined>();
    const queuedTask = vi.fn();
    const first = firstSession.scheduleLayout('first', () => gate.promise);
    const queued = queuedSession.scheduleLayout('queued', queuedTask);

    await Promise.resolve();
    queuedSession.cancel();

    await expect(queued).rejects.toMatchObject({ name: 'AbortError' });
    expect(queuedTask).not.toHaveBeenCalled();
    expect(firstSession.signal.aborted).toBe(false);

    gate.resolve(undefined);
    await expect(first).resolves.toBeUndefined();
    firstSession.dispose();
    service.dispose();
  });

  it('不同 AssetImportService 的布局队列隔离，dispose 只取消所属实例', async () => {
    const firstService = new AssetImportService();
    const secondService = new AssetImportService();
    const gate = deferred<undefined>();
    const first = firstService.createSession().scheduleLayout('first', () => gate.promise);
    const second = secondService.createSession().scheduleLayout('second', () => 42);

    firstService.dispose();

    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    await expect(second).resolves.toBe(42);
    gate.resolve(undefined);
    secondService.dispose();
  });

  it('缺少 Provider、空上传 URL 明确失败，dispose 取消全部 session 并禁止新建', async () => {
    const missing = new AssetImportService().createSession();

    await expect(missing.uploadAsset('video', file('video.mp4'))).rejects.toThrow('assetImportProvider');

    const empty = new AssetImportService({
      provider: { uploadAsset: async () => ({ url: '   ' }) },
    }).createSession();

    await expect(empty.uploadAsset('effect', file('effect.ge'))).rejects.toThrow('有效 URL');

    const service = new AssetImportService();
    const first = service.createSession();
    const second = service.createSession();

    service.dispose();
    expect(first.signal.aborted).toBe(true);
    expect(second.signal.aborted).toBe(true);
    expect(service.activeSessionCount).toBe(0);
    expect(() => service.createSession()).toThrow('已销毁');
  });
});
