import { ArtisItemType } from '@galacean/artis';
import type { ArtisPageShellState } from './state';

export function createSpriteTextActions (state: ArtisPageShellState, deps: { getSelectedElementIds: () => string[]; refreshItemList: () => void; initSpriteTextEditFromSelection: () => void }) {
  const { artisRef, addLog, textEditContent } = state;
  const { getSelectedElementIds, refreshItemList, initSpriteTextEditFromSelection } = deps;

  // ===== 精准改字（SpriteTextEdit） =====
  // 取选中 sprite 的视图包围盒，初始化 3 个横向片段：上(未改)、中(已改)、下(编辑中)。
  // initResult 的 box 角点为相对 originBox.min 的像素偏移。
  const handleInitSpriteTextEdit = () => {
    if (!artisRef.current) {
      return;
    }
    const artis = artisRef.current;
    const elementId = getSelectedElementIds()[0];
    const item = artis.store.items.find(i => i.id === elementId);

    if (!elementId || item?.type !== ArtisItemType.SPRITE) {
      addLog('⚠️ 请先选中一个图片(sprite)元素');

      return;
    }

    // gizmo 内部按 instanceId(=getInstanceId) 比对 player item，Artis(RegistryIdentityStrategy) 下
    // elementId ≠ instanceId，故业务侧须先 toVfxItemId 翻译再下发（SceneArtis identity 直返原值）。
    const instanceId = artis.item.toVfxItemId(elementId);

    // 从元素投影派生视图包围盒作为 originBox。
    const originBox = artis.item.getViewBox(elementId);
    const size = originBox.getSize();
    const pad = 8;
    const innerW = Math.max(0, size.x - pad * 2);
    const bandH = Math.max(0, (size.y - pad * 4) / 3);

    // 构造一个横向条带的 4 角点（相对 originBox.min 的像素偏移）
    const band = (row: number): [[number, number], [number, number], [number, number], [number, number]] => {
      const top = pad + row * (bandH + pad);
      const left = pad;
      const right = pad + innerW;
      const bottom = top + bandH;

      return [
        [left, top],
        [right, top],
        [right, bottom],
        [left, bottom],
      ];
    };

    // 精准改字片段包含 text、box 和 hasChanged。
    const spriteTextInfos = [
      { hasChanged: false, text: '未改动片段', box: band(0) },
      { hasChanged: true, text: '已改动片段', box: band(1) },
      { hasChanged: false, text: textEditContent || '编辑中片段', box: band(2) },
    ];

    // 给元素新增「精准改字」属性：片段信息写入元素 extension，便于后续读回/持久化（属性 key: spriteText）
    artis.item.getArtisItem(elementId)?.setExtension('spriteText', spriteTextInfos);

    // 先切到精准改字状态：setState 会重建 Gizmo（旧实例 dispose），故 initResult 须在切状态之后
    artis.states.activate('imageTextEdit');
    // 切状态后 gizmo 是新实例，从刚写入的元素 spriteText 属性恢复 result（clearResultData + initResult）
    initSpriteTextEditFromSelection();
    // 第 3 个片段(index 2)设为编辑中，渲染文本（按 instanceId 命中 result）
    artis.gizmoManager.get('sprite-text-edit')?.setEditState(instanceId, 2, true);
    addLog('✏️ 已初始化 3 个改字片段，并给元素新增 spriteText 属性（extension）');
  };

  // 把输入框文本写入编辑中片段(index 2)并刷新（id 须用 instanceId，与 init 时下发一致）
  const handleApplySpriteText = () => {
    if (!artisRef.current) {
      return;
    }
    const artis = artisRef.current;
    const gizmo = artis.gizmoManager.get('sprite-text-edit');
    const elementId = getSelectedElementIds()[0];

    if (!gizmo || !elementId) {
      addLog('⚠️ 请先选中元素并初始化改字示例');

      return;
    }
    const instanceId = artis.item.toVfxItemId(elementId);

    gizmo.setText(instanceId, 2, textEditContent || '编辑中片段');
    gizmo.setChangedState(instanceId, 2, true);
    // 同步回写元素 spriteText 属性，保证下次切换状态能恢复最新编辑结果
    const item = artis.item.getArtisItem(elementId);
    const infos = (item?.getExtension('spriteText') ?? []) as { hasChanged: boolean; text: string; box: unknown }[];

    if (infos[2]) {
      infos[2] = { ...infos[2], text: textEditContent || '编辑中片段', hasChanged: true };
      item?.setExtension('spriteText', infos);
    }
    addLog(`✏️ 编辑文本已生效: ${textEditContent || '编辑中片段'}`);
  };

  const handleDeleteSelected = () => {
    if (!artisRef.current) {
      return;
    }
    const artis = artisRef.current;
    const selectedIds = getSelectedElementIds();

    if (selectedIds.length === 0) {
      addLog('⚠️ 没有选中元素');

      return;
    }
    artis.command.execute('item.delete', { itemIds: selectedIds });
    refreshItemList();
    addLog(`🗑️ 删除 ${selectedIds.length} 个元素（Command）`);
  };

  return { handleInitSpriteTextEdit, handleApplySpriteText, handleDeleteSelected };
}
