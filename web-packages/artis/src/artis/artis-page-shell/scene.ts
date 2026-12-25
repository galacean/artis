import type { SceneSourceInput, SceneView } from '@galacean/artis';
import { Box2, getNormalizeBoxByBoxes, SceneArtis, Vector2, maskConfig } from '@galacean/artis';
import type { ArtisPageShellState } from './state';
import type { MaskMode, SceneViewEditorItem } from '../artis-page-modules';
import { SUBJECT_MASK_IMAGE_URL, makeSource, makeView } from './helpers';

export function createSceneActions (state: ArtisPageShellState, deps: { getSelectedElementIds: () => string[] }) {
  const {
    artisRef, setIsPlaying, setSceneList, setLastLoadedKey, setSceneStatus,
    addLog, sceneSources, setSceneSources, sizeAdaptEnabled, lastLoadedKey, setBrushSize, brushSize,
    setMaskMode, maskColorInput, maskBackgroundColorInput, cutBox, expandBox,
  } = state;
  const { getSelectedElementIds } = deps;

  // 刷新场景列表 + 当前激活场景（run / switch / 重建后调用）
  const refreshSceneList = () => {
    const artis = artisRef.current;

    if (!artis || !(artis instanceof SceneArtis)) {
      setSceneList([]);

      return;
    }
    const scenes = artis.store.scenes;
    const activeId = artis.activeSceneId;

    setSceneList(scenes.map((s, idx) => ({
      id: s.id,
      // 列表项标签：序号 + 来源 + (adapted) 视图尺寸 + 只读标记
      label: `${idx + 1}.[${s.source}]${s.readonly ? ' 🔒' : ''}${s.source === 'adapted' && s.adapt?.viewSize ? ` ${s.adapt.viewSize[0]}×${s.adapt.viewSize[1]}` : ''}`,
      active: s.id === activeId,
      readonly: s.readonly,
      hasSafeArea: s.adapt?.safeArea.some(value => value > 0) ?? false,
    })));
  };

  // ===== Scene 入参编辑：source / view 增删改 =====
  const addSource = () => {
    setSceneSources(prev => [...prev, makeSource()]);
  };
  const removeSource = (id: string) => {
    setSceneSources(prev => prev.length > 1 ? prev.filter(s => s.id !== id) : prev);
  };
  const updateSourceUrl = (id: string, url: string) => {
    setSceneSources(prev => prev.map(s => (s.id === id ? { ...s, url } : s)));
  };
  const addView = (sourceId: string) => {
    setSceneSources(prev => prev.map(s => (s.id === sourceId ? { ...s, views: [...s.views, makeView()] } : s)));
  };
  const removeView = (sourceId: string, key: string) => {
    setSceneSources(prev => prev.map(s => (s.id === sourceId ? { ...s, views: s.views.filter(v => v.key !== key) } : s)));
  };
  const updateView = (sourceId: string, key: string, patch: Partial<SceneViewEditorItem>) => {
    setSceneSources(prev => prev.map(s => (s.id === sourceId ? { ...s, views: s.views.map(v => (v.key === key ? { ...v, ...patch } : v)) } : s)));
  };

  const handleSwitchScene = (sceneId: string) => {
    const artis = artisRef.current as SceneArtis | null;

    if (!artis || !(artis instanceof SceneArtis)) {
      return;
    }
    if (artis.activeSceneId === sceneId) {
      return;
    }
    setIsPlaying(false);
    addLog(`🔁 切换场景 → ${sceneId}`);
    void artis.switchScene(sceneId);
  };

  const handleLoadJson = async () => {
    const artis = artisRef.current as SceneArtis | null;

    if (!artis || !(artis instanceof SceneArtis)) {
      addLog('❌ 请先在 Scene 页初始化');

      return;
    }
    // 校验：至少一条 source 且 url 非空
    const validSources = sceneSources.filter(s => s.url.trim() !== '');

    if (validSources.length === 0) {
      setSceneStatus('加载失败：无有效 source');
      addLog('❌ 加载失败：请填写至少一条产物源 URL');

      return;
    }
    // 重复加载校验：入参指纹（sources + 自适应开关）与上次成功加载一致则跳过，
    // 避免多次点击触发无谓的场景重建与 Player 重载。
    const loadKey = JSON.stringify({
      adapt: sizeAdaptEnabled,
      sources: validSources.map(s => ({
        url: s.url.trim(),
        views: s.views.map(v => ({ viewSize: v.viewSize, safeArea: v.safeArea, direction: v.direction, tick: v.tick })),
      })),
    });

    if (loadKey === lastLoadedKey) {
      const sceneCount = artis.store.scenes.length;

      setSceneStatus(`已加载（${sceneCount} 个场景），入参未变，跳过重复加载`);
      addLog('ℹ️ 入参与上次加载一致，跳过重复加载');

      return;
    }
    // 组装 SceneArtisRunInput：编辑器项 → SceneSourceInput[]
    const sources: SceneSourceInput[] = validSources.map(s => ({
      url: s.url.trim(),
      views: s.views.map<SceneView>(v => ({
        viewSize: v.viewSize,
        safeArea: v.safeArea,
        direction: v.direction,
        tick: v.tick,
      })),
    }));

    // 运行前设尺寸自适应开关（影响 views 是否走 SizeAdapt 重排）
    artis.setSizeAdaptEnabled(sizeAdaptEnabled);

    setSceneStatus('加载 JSON 中…');
    await artis.run({ sources })
      .then(() => {
        const activeId = artis.activeSceneId ?? '?';
        const count = artis.activeScene?.items.length ?? 0;
        const sceneCount = artis.store.scenes.length;

        setSceneStatus(`已加载（${sceneCount} 个场景，当前 ${activeId}，${count} 个元素）`);
        addLog(`📄 加载完成：${sceneCount} 个场景，激活 ${activeId}`);
        setLastLoadedKey(loadKey);
        refreshSceneList();
      })
      .catch((error: unknown) => {
        setSceneStatus('加载失败');
        addLog(`❌ Error: ${error instanceof Error ? error.message : String(error)}`);
      });
  };

  const handlePlay = () => {
    const artis = artisRef.current as SceneArtis | null;

    if (!artis || !(artis instanceof SceneArtis)) {
      return;
    }
    artis.play();
    setIsPlaying(true);
    addLog('▶ 播放');
  };

  const handlePause = () => {
    const artis = artisRef.current as SceneArtis | null;

    if (!artis || !(artis instanceof SceneArtis)) {
      return;
    }
    artis.stop();
    setIsPlaying(false);
    addLog('⏸ 暂停（stop，进入编辑态）');
  };

  const handleSwitchBackground = (type: 'color' | 'dot-board' | 'chess-board') => {
    if (!artisRef.current) {
      return;
    }
    switch (type) {
      case 'color':
        artisRef.current.setBackground({ type: 'color', color: '#f0f0f0' });

        break;
      case 'dot-board':
        artisRef.current.setBackground({ type: 'dot-board' });

        break;
      case 'chess-board':
        artisRef.current.setBackground({ type: 'chess-board' });

        break;
    }
    addLog(`🎨 背景切换: ${type}`);
  };

  const handleApplyCutBox = () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const gizmo = artis.gizmoManager.get('image-cut');

    if (gizmo) {
      const selectedId = getSelectedElementIds()[0];
      const itemBox = artis.item.getPixelBox(selectedId);
      const currentBox = new Box2(
        new Vector2(cutBox.minX, cutBox.minY).add(itemBox.min),
        new Vector2(cutBox.maxX, cutBox.maxY).add(itemBox.min),
      );
      const normalizeBox = getNormalizeBoxByBoxes(itemBox, currentBox);

      normalizeBox.min.x = Math.max(normalizeBox.min.x, 0);
      normalizeBox.min.y = Math.max(normalizeBox.min.y, 0);
      normalizeBox.max.x = Math.min(normalizeBox.max.x, 1);
      normalizeBox.max.y = Math.min(normalizeBox.max.y, 1);
      gizmo.setCutBox(normalizeBox);
    }
    addLog(`✂️ 裁剪区域设置: (${cutBox.minX},${cutBox.minY})→(${cutBox.maxX},${cutBox.maxY})`);
  };

  const handleApplyExpandBox = () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const gizmo = artis.gizmoManager.get('image-expand');

    if (gizmo) {
      const selectedId = getSelectedElementIds()[0];
      const itemBox = artis.item.getPixelBox(selectedId);
      const currentBox = new Box2(
        new Vector2(expandBox.minX, expandBox.minY).add(itemBox.min),
        new Vector2(expandBox.maxX, expandBox.maxY).add(itemBox.min),
      );
      const normalizeBox = getNormalizeBoxByBoxes(itemBox, currentBox);

      normalizeBox.min.x = Math.min(normalizeBox.min.x, 0);
      normalizeBox.min.y = Math.min(normalizeBox.min.y, 0);
      normalizeBox.max.x = Math.max(normalizeBox.max.x, 1);
      normalizeBox.max.y = Math.max(normalizeBox.max.y, 1);
      gizmo.setExpandBox(normalizeBox);
    }
    addLog(`🔲 扩展区域设置: (${expandBox.minX},${expandBox.minY})→(${expandBox.maxX},${expandBox.maxY})`);
  };

  const handleBrushSizeChange = (nextBrushSize: number) => {
    setBrushSize(nextBrushSize);
    const gizmoManager = artisRef.current?.gizmoManager;

    if (gizmoManager?.get('mask')) {
      gizmoManager.configs.set(maskConfig, { brushSize: nextBrushSize });
    }
  };

  const handleMaskModeChange = (mode: MaskMode) => {
    const labels: Record<MaskMode, string> = {
      paint: '涂抹',
      erase: '擦除',
      'box-paint': '框选涂抹',
      'box-erase': '框选擦除',
    };

    setMaskMode(mode);
    artisRef.current?.gizmoManager.get('mask')?.setMode(mode);
    addLog(`🖌️ 蒙版模式: ${labels[mode]}`);
  };

  const handleApplyMask = () => {
    const gizmoManager = artisRef.current?.gizmoManager;

    if (gizmoManager?.get('mask')) {
      gizmoManager.configs.set(maskConfig, { brushSize });
    }
    addLog(`🖌️ 蒙版生效 (笔刷: ${brushSize}px)`);
  };

  const handleClearMask = () => {
    artisRef.current?.operations?.clearMaskGizmo();
    addLog('🧹 蒙版已清空');
  };

  const handleApplyMaskColors = () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const maskColor = parseInt(maskColorInput.slice(1), 16);
    const maskBackgroundColor = parseInt(maskBackgroundColorInput.slice(1), 16);

    artis.operations.setMaskGizmoConfig({ maskColor, maskBackgroundColor });
    addLog(`🎨 蒙版颜色已生效 (maskColor=${maskColorInput}→0x${maskColor.toString(16).toUpperCase().padStart(6, '0')}, maskBg=${maskBackgroundColorInput})`);
  };

  const handleSetMaskImage = (enabled: boolean) => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    artis.operations.setMaskGizmoConfig({ maskImage: enabled ? SUBJECT_MASK_IMAGE_URL : '' });
    addLog(enabled ? '🖼️ 蒙版图片 URL 已设置 (maskImage)' : '🧹 蒙版图片已清除 (maskImage="")');
  };

  state.refreshSceneListRef.current = refreshSceneList;

  return {
    addSource, removeSource, updateSourceUrl, addView, removeView, updateView, handleSwitchScene,
    handleLoadJson, handlePlay, handlePause, handleSwitchBackground, handleApplyCutBox, handleApplyExpandBox,
    handleBrushSizeChange, handleMaskModeChange, handleApplyMask, handleClearMask, handleApplyMaskColors, handleSetMaskImage,
  };
}
