import { useEffect } from 'react';
import { Artis } from '@galacean/artis';
import { isDesignSystemCardItem } from '@/ui-design-system/design-system-menu';
import { EDITOR_FEATURE_MODULE_TABS, SCENE_FEATURE_MODULE_TABS } from '../artis-page-controls/constants';
import { useArtisPageShellState } from './state';
import { useArtisPageShellRuntime } from './runtime';
import { createSelectionActions } from './selection';
import { createPropertyActions } from './properties';
import { createCreationActions } from './creation';
import { createResourceActions } from './resources';
import { createResourceExtraActions } from './resources-extra';
import { createSpriteTextActions } from './sprite';
import { createDiagnosticsActions, useArtisPageShellKeyboard } from './diagnostics';
import { createSceneActions } from './scene';
import { useExportActions } from './export';
import { ArtisPageShellView } from './view';
import '../artis-page.less';

/**
 * Artis 页面（共享实现）
 *
 * `artisMode` 决定实例构造与是否渲染 SceneArtis 专属控制块：
 * - 'editor' → Artis（编辑数据驱动、空白画布）
 * - 'scene'  → SceneArtis（JSON 驱动、场景为中心）
 *
 * 两个派生页面 ArtisPage / SceneArtisPage 各自固定 artisMode，
 * 便于后续按页面独立加需求；当前功能保持一致。
 */
export type ArtisPageShellProps = {
  artisMode: 'editor' | 'scene';
}

export function ArtisPageShell ({ artisMode }: ArtisPageShellProps) {
  const isScene = artisMode === 'scene';
  const featureModuleTabs = isScene ? SCENE_FEATURE_MODULE_TABS : EDITOR_FEATURE_MODULE_TABS;
  const state = useArtisPageShellState(isScene);
  const { artisInstance, selectedIds, setSpriteColorAdjustmentTargetId } = state;

  useEffect(() => {
    const artis = artisInstance;

    if (!artis) {
      return;
    }
    const onOpenSpriteColorAdjustment = (event: Event): void => {
      const targetId = (event as CustomEvent<{ targetId?: unknown }>).detail?.targetId;

      if (typeof targetId === 'string') {
        setSpriteColorAdjustmentTargetId(targetId);
      }
    };

    artis.container.addEventListener('artis:open-sprite-color-adjustment', onOpenSpriteColorAdjustment);

    return () => artis.container.removeEventListener('artis:open-sprite-color-adjustment', onOpenSpriteColorAdjustment);
  }, [artisInstance, setSpriteColorAdjustmentTargetId]);

  const runtime = useArtisPageShellRuntime(state, artisMode);
  const selection = createSelectionActions(state);
  const { getSelectedElementIds, setSelectedElementIds, refreshItemList, refreshSelectedInfo, initSpriteTextEditFromSelection } = selection;
  const properties = createPropertyActions(state, { getSelectedElementIds, refreshSelectedInfo });
  const creation = createCreationActions(state, { getSelectedElementIds, setSelectedElementIds, refreshItemList, refreshSelectedInfo });
  const resources = createResourceActions(state, { getSelectedElementIds, setSelectedElementIds, refreshItemList });
  const resourceExtra = createResourceExtraActions(state, {
    getSelectedElementIds, setSelectedElementIds, refreshItemList,
    handleCreateFromLocalImage: resources.handleCreateFromLocalImage,
    handleCreateFromLocalVideo: resources.handleCreateFromLocalVideo,
  });
  const sprite = createSpriteTextActions(state, { getSelectedElementIds, refreshItemList, initSpriteTextEditFromSelection });
  const diagnostics = createDiagnosticsActions(state);
  const scene = createSceneActions(state, { getSelectedElementIds });
  const exports = useExportActions(state, getSelectedElementIds);

  useArtisPageShellKeyboard(state, { handleDeleteSelected: sprite.handleDeleteSelected, handlePlay: scene.handlePlay, handlePause: scene.handlePause });

  const designSystemArtis = !isScene && artisInstance instanceof Artis ? artisInstance : null;
  const designSystemSelected = Boolean(
    designSystemArtis &&
    selectedIds[0] &&
    isDesignSystemCardItem(designSystemArtis.item.getArtisItem(selectedIds[0])),
  );

  return <ArtisPageShellView {...state} {...runtime} {...selection} {...properties} {...creation} {...resources} {...resourceExtra} {...sprite} {...diagnostics} {...scene} {...exports} artisMode={artisMode} isScene={isScene} featureModuleTabs={featureModuleTabs} designSystemArtis={designSystemArtis} designSystemSelected={designSystemSelected} />;
}
