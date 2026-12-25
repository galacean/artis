import type { ExportItemParams, FileBuffer } from '@galacean/export-media';
import type { EffectsItem, SceneEntrySnapshot } from '@galacean/artis';
import { SceneVideoExportRange } from '../artis-page-modules/types';

/** 按特效元素当前的像素尺寸导出，保持特效原始时间线。 */
export function createEffectsVideoExportParams (
  item: Pick<EffectsItem, 'effectsScene' | 'pixelWidth' | 'pixelHeight' | 'name'>,
): ExportItemParams {
  if (!item.effectsScene?.compositions.length) {
    throw new Error('特效资源尚未加载完成，请稍后重试');
  }
  const scene = JSON.parse(JSON.stringify(item.effectsScene)) as ExportItemParams['scene'];

  return createVideoExportParams(scene, [Math.abs(item.pixelWidth), Math.abs(item.pixelHeight)], item.name || 'animation');
}

/** 使用当前场景快照及其视图配置，裁剪时仍按完整视图渲染。 */
export function createSceneVideoExportParams (
  entry: Pick<SceneEntrySnapshot, 'scene' | 'adapt' | 'contentSize'>,
  range: SceneVideoExportRange = SceneVideoExportRange.Full,
): ExportItemParams {
  const { scene, adapt, contentSize } = entry;
  const composition = scene.compositionId
    ? scene.compositions.find(item => item.id === scene.compositionId)
    : scene.compositions[0];
  const size = adapt?.viewSize ?? composition?.previewSize ?? contentSize;
  const params = createVideoExportParams(scene, size);

  if (range === SceneVideoExportRange.SafeArea) {
    const safeArea = adapt?.safeArea ?? [0, 0, 0, 0];
    const [top, bottom, left, right] = safeArea;
    const width = size[0] - left - right;
    const height = size[1] - top - bottom;

    if (safeArea.some(value => !Number.isFinite(value) || value < 0) || width <= 0 || height <= 0) {
      throw new Error('安全区无效：边距需为非负数，且安全区内的宽高必须大于 0');
    }
    if (safeArea.some(value => value > 0)) {
      // 将逻辑视图中的边界映射到取整后的渲染尺寸，避免小数尺寸带来偏移。
      const scaleX = params.size[0] / size[0];
      const scaleY = params.size[1] / size[1];

      params.crop = { x: left * scaleX, y: top * scaleY, width: width * scaleX, height: height * scaleY };
      params.name += '-safe-area';
    }
  }

  return params;
}

/** 将当前场景快照转换成 MP4 任务，保留原始播放时长。 */
export function createVideoExportParams (
  scene: ExportItemParams['scene'],
  size: [number, number],
  name?: string,
): ExportItemParams {
  const composition = scene.compositionId
    ? scene.compositions.find(item => item.id === scene.compositionId)
    : scene.compositions[0];

  if (!composition || !Number.isFinite(composition.duration) || composition.duration <= 0) {
    throw new Error('场景缺少有效的动效时长');
  }
  if (size.some(value => !Number.isFinite(value) || value <= 0)) {
    throw new Error('场景缺少有效的导出尺寸');
  }

  return {
    scene,
    size: [Math.max(1, Math.ceil(size[0])), Math.max(1, Math.ceil(size[1]))],
    name: getExportName(name || composition.name || 'animation'),
    folderName: 'artis-export',
    fps: 30,
    backgroundColor: '#ffffff',
  };
}

export function getExportName (name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'animation';
}

/** 按需加载编码器；完成事件才是成功依据，Promise 结算也可能表示失败或取消。 */
export async function exportVideo (
  params: ExportItemParams,
  signal: AbortSignal,
  onProgress: (progress: number) => void,
): Promise<Blob> {
  signal.throwIfAborted();
  const { Exporter } = await import('@galacean/export-media');

  signal.throwIfAborted();
  const exporter = new Exporter({ mediaType: 'MP4', isOutputBuffer: true });
  const cancel = () => exporter.onCancel();
  let succeeded = false;
  let output: FileBuffer | undefined;

  exporter.on('progress', onProgress);
  exporter.on('complete', (success, _infos, buffers) => {
    succeeded = success;
    output = buffers?.[0];
  });
  signal.addEventListener('abort', cancel, { once: true });
  try {
    await exporter.onExport([params]);
    signal.throwIfAborted();
    if (!succeeded || !output?.byteLength) {
      throw new Error('视频导出失败，请检查场景资源和网络后重试');
    }

    return new Blob([new Uint8Array(output)], { type: 'video/mp4' });
  } finally {
    signal.removeEventListener('abort', cancel);
    exporter.dispose();
  }
}

/** 下载后延迟回收 URL，让浏览器有机会读取媒体文件。 */
export function downloadExportBlob (blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  try {
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
