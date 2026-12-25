import { useEffect, useRef, useState } from 'react';
import { Artis, ArtisItemType, isEffectsItem, SceneArtis } from '@galacean/artis';
import type { ExportItemParams } from '@galacean/export-media';
import type { ArtisPageShellState } from './state';
import { SceneVideoExportRange } from '../artis-page-modules/types';
import { createEffectsVideoExportParams, createSceneVideoExportParams, downloadExportBlob, exportVideo, getExportName } from './media-export';

export function useExportActions (state: ArtisPageShellState, getSelectedElementIds: () => string[]) {
  const { artisRef, artisInstance, isScene, selectedIds, selectedInfo, addLog } = state;
  const exportControllerRef = useRef<AbortController | null>(null);
  const [videoExportProgress, setVideoExportProgress] = useState<number | null>(null);

  useEffect(() => {
    setVideoExportProgress(null);

    return () => {
      exportControllerRef.current?.abort();
      exportControllerRef.current = null;
    };
  }, [artisInstance]);

  const canExportEffects = !isScene && selectedIds.length === 1 && selectedInfo?.type === ArtisItemType.EFFECTS;

  const getEffectsExportItem = () => {
    const artis = artisRef.current;
    const ids = getSelectedElementIds();
    const item = ids.length === 1 ? artis?.item.getArtisItem(ids[0]) : undefined;

    if (!(artis instanceof Artis) || !item || !isEffectsItem(item)) {
      throw new Error('请先选中一个特效元素');
    }
    if (!item.effectsScene?.compositions.length) {
      throw new Error('特效资源尚未加载完成，请稍后重试');
    }

    return item;
  };

  const runVideoExport = async (getParams: () => ExportItemParams) => {
    if (exportControllerRef.current) {
      return;
    }
    const controller = new AbortController();

    exportControllerRef.current = controller;
    setVideoExportProgress(0);
    try {
      const params = getParams();
      const size = params.crop ? [params.crop.width, params.crop.height] : params.size;
      const outputSize = size.map(value => Math.ceil(value / 2) * 2);

      addLog(`🎬 开始导出视频：${params.name}（${outputSize.join('×')}，30 FPS）`);
      const blob = await exportVideo(params, controller.signal, progress => {
        if (exportControllerRef.current === controller && !controller.signal.aborted) {
          setVideoExportProgress(Math.min(99, Math.max(0, Math.round(progress * 100))));
        }
      });

      if (exportControllerRef.current === controller && !controller.signal.aborted) {
        downloadExportBlob(blob, `${params.name}.mp4`);
        addLog(`✅ 已导出视频：${params.name}.mp4`);
      }
    } catch (error) {
      if (exportControllerRef.current === controller) {
        addLog(controller.signal.aborted ? '⏹ 已取消视频导出' : `❌ ${error instanceof Error ? error.message : String(error)}`);
      }
    } finally {
      if (exportControllerRef.current === controller) {
        exportControllerRef.current = null;
        setVideoExportProgress(null);
      }
    }
  };

  const handleExportSceneVideo = (range: SceneVideoExportRange = SceneVideoExportRange.Full) => runVideoExport(() => {
    const artis = artisRef.current;
    const entry = artis instanceof SceneArtis ? artis.activeScene : undefined;

    if (!entry) {
      throw new Error('请先加载并激活一个场景');
    }

    return createSceneVideoExportParams(entry, range);
  });

  const handleExportEffectsVideo = () => runVideoExport(() => createEffectsVideoExportParams(getEffectsExportItem()));

  const handleExportEffectsJson = () => {
    try {
      const item = getEffectsExportItem();
      const name = getExportName(item.name || 'animation');

      downloadExportBlob(new Blob([JSON.stringify(item.effectsScene, null, 2)], { type: 'application/json' }), `${name}.json`);
      addLog(`✅ 已导出动效：${name}.json`);
    } catch (error) {
      addLog(`❌ ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const handleCancelVideoExport = () => exportControllerRef.current?.abort();

  return {
    canExportEffects, videoExportProgress, handleExportSceneVideo, handleExportEffectsVideo,
    handleExportEffectsJson, handleCancelVideoExport,
  };
}
