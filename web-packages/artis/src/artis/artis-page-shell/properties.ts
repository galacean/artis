import type { AlignType, DistributeType, ItemSchema } from '@galacean/artis';
import { ArtisItemType, ReorderType, spec, generateGUID, FrameLayoutMode, RichTextEditMode, buildRichTextBasePatch, formatRichTextSelection } from '@galacean/artis';
import { PROPERTY_BOOLEAN_FIELDS, PROPERTY_KEY_MAP, PROPERTY_NUMERIC_FIELDS } from '../artis-page-controls/constants';
import type { ArtisPageShellState } from './state';
import { triggerDownload } from './helpers';
import { FONT_FAMILY_CALLBACK_SCENARIO } from '../artis-page-modules';
import { parseRichTextStylePatch, getRichTextSelection, isRichTextInlineField } from './rich-text-properties';

export function createPropertyActions (state: ArtisPageShellState, deps: { getSelectedElementIds: () => string[]; refreshSelectedInfo: () => void }) {
  const { artisRef, selectedInfo, addLog, fontFamilyCallbackScenarioItemIdRef, setFontFamilyCallbackScenario } = state;
  const { getSelectedElementIds, refreshSelectedInfo } = deps;

  const handleUpdateProperty = (key: string, value: string) => {
    if (!artisRef.current || !selectedInfo) {
      return;
    }
    const artis = artisRef.current;
    const numValue = Number(value);
    const item = artis.store.items.find(i => i.id === selectedInfo.id);

    if (item?.type === ArtisItemType.RICH_TEXT) {
      const range = getRichTextSelection(artis, item.id);

      if (isRichTextInlineField(key)) {
        const patch = parseRichTextStylePatch(key, value);
        const mode = artis.editor2D.getActiveEditMode();

        if (!patch) {
          addLog('⚠️ 富文本属性值无效');
        } else if (range && mode instanceof RichTextEditMode) {
          formatRichTextSelection(mode, item.property, patch);
        } else {
          artis.command.execute('item.updateProperty', { itemId: item.id, property: buildRichTextBasePatch(item.property, patch) });
        }
        refreshSelectedInfo();

        return;
      }
      if (range) {
        return;
      }
    }

    const execute = (key: string, value: unknown) => {
      artis.command.execute('item.updateProperty', {
        itemId: selectedInfo.id,
        property: { [key]: value },
      });
    };

    if (key === 'name') {
      artis.operations.setItemName(selectedInfo.id, value);
      // 复合 vec2 属性：position/scale 按 X/Y 单独编辑
    } else if (key === 'positionX' || key === 'positionY') {
      if (!item) {
        return;
      }
      const pos = [...(item.property.position ?? [0, 0])] as [number, number];

      if (key === 'positionX') {
        pos[0] = numValue;
      } else {
        pos[1] = numValue;
      }
      execute('position', pos);
    } else if (key === 'scaleX' || key === 'scaleY') {
      if (!item) {
        return;
      }
      const sc = [...((item.property as { scale?: [number, number] }).scale ?? [1, 1])] as [number, number];

      if (key === 'scaleX') {
        sc[0] = numValue;
      } else {
        sc[1] = numValue;
      }
      execute('scale', sc);
    } else if (key === 'loadingTipText') {
      const tips = item?.property.loadingTips;

      execute('loadingTips', tips?.type === 'image'
        ? { ...tips, fallbackText: value }
        : { type: 'text', text: value });
    } else if (key === 'color' || key === 'outlineColor') {
      // "r,g,b,a"（0~1）字符串 → vec4；非法则跳过
      const parts = value.split(',').map(s => Number(s.trim()));

      if (parts.length === 4 && parts.every(n => !Number.isNaN(n))) {
        execute(key, parts);
      } else {
        addLog(`⚠️ ${key} 需为 "r,g,b,a" 格式`);

        return;
      }
    } else {
      // 标量数值 / 布尔 / 字符串枚举，按 propertyKey 映射后下发
      const propertyKey = PROPERTY_KEY_MAP[key] ?? key;

      if (PROPERTY_NUMERIC_FIELDS.has(key)) {
        execute(propertyKey, numValue);
      } else if (PROPERTY_BOOLEAN_FIELDS.has(key)) {
        execute(propertyKey, value === 'true');
      } else {
        execute(propertyKey, value);
      }
    }
    refreshSelectedInfo();
    addLog(`✏️ 属性修改: ${key}`);
  };

  // ===== 修改文字字体（走 item.setFontFamily 命令，可撤销/重做） =====
  const handleApplyFontFamily = async () => {
    const artis = artisRef.current;

    if (!artis || !selectedInfo) {
      return;
    }
    if (selectedInfo.type !== 'text') {
      addLog('⚠️ 修改文字字体需要选中一个文本(text)元素');

      return;
    }
    const fontFamily = 'WDCH-';
    const fontUrl = 'https://gw.alipayobjects.com/hrn/font?bizType=common&fontFamily=WDCH-&text=%E8%AF%B7%E8%BE%93%E5%85%A5%E6%96%87%E6%9C%AC';
    const args: { itemId: string; fontFamily: string; fontUrl?: string } = {
      itemId: selectedInfo.id,
      fontFamily,
      fontUrl,
    };
    const command = artis.command.execute('item.setFontFamily', args);

    await command.completion;
    refreshSelectedInfo();
    addLog(`🔤 修改字体: ${fontFamily}${fontUrl ? ` · ${fontUrl}` : ''}`);
  };

  // ===== 动态子集字体 text.input 回调回归案例 =====
  const handleCreateFontFamilyCallbackScenario = async () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }

    const itemId = generateGUID();

    fontFamilyCallbackScenarioItemIdRef.current = itemId;
    setFontFamilyCallbackScenario({ status: 'loading', itemId });

    try {
      artis.operations.closeTextGizmo();
      const schema: ItemSchema = {
        id: itemId,
        type: ArtisItemType.TEXT,
        name: `动态字体回调_${Date.now()}`,
        property: {
          width: 360,
          height: 48,
          position: [540, 800],
          text: FONT_FAMILY_CALLBACK_SCENARIO.initialText,
          fontSize: 40,
          fontFamily: 'sans-serif',
          lineHeight: 48,
          color: [0, 0, 0, 1],
        },
      };

      artis.command.execute('item.create', { schemas: schema });
      const command = artis.command.execute('item.setFontFamily', {
        itemId,
        fontFamily: FONT_FAMILY_CALLBACK_SCENARIO.sourceFontFamily,
        fontUrl: FONT_FAMILY_CALLBACK_SCENARIO.sourceFontUrl,
      });

      await command.completion;

      if (artisRef.current !== artis || fontFamilyCallbackScenarioItemIdRef.current !== itemId) {
        return;
      }
      artis.operations.openTextGizmo(itemId);
      refreshSelectedInfo();
      setFontFamilyCallbackScenario({ status: 'ready', itemId });
      addLog(`✅ 动态字体回调案例已就绪: ${itemId}`);
    } catch (error) {
      if (fontFamilyCallbackScenarioItemIdRef.current !== itemId) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);

      setFontFamilyCallbackScenario({ status: 'error', itemId, error: message });
      addLog(`❌ 动态字体回调案例初始化失败: ${message}`);
    }
  };

  const handleInputFontFamilyCallbackScenario = async () => {
    const artis = artisRef.current;
    const itemId = fontFamilyCallbackScenarioItemIdRef.current;

    if (!artis || !itemId) {
      return;
    }

    artis.operations.openTextGizmo(itemId);
    for (let attempt = 0; attempt < 8; attempt++) {
      const gizmo = artis.gizmoManager.get('text');

      if (gizmo?.isEditing && gizmo.textAreaElement.style.display === 'block') {
        const textArea = gizmo.textAreaElement;

        textArea.value = FONT_FAMILY_CALLBACK_SCENARIO.inputText;
        textArea.setSelectionRange(textArea.value.length, textArea.value.length);
        textArea.dispatchEvent(new Event('input', { bubbles: true }));
        addLog(`⌨️ 动态字体回调案例输入: ${FONT_FAMILY_CALLBACK_SCENARIO.inputText}`);

        return;
      }
      await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));
    }

    setFontFamilyCallbackScenario(prev => ({
      ...prev,
      status: 'error',
      error: 'TextGizmo 输入框未就绪，请重新运行案例',
    }));
    addLog('❌ 动态字体回调案例输入失败: TextGizmo 未就绪');
  };

  // ===== 批量修改文字属性（走 item.updatePropertyBySchema 命令，单条入史·可 undo/redo） =====
  const handleBatchUpdateTextProperties = () => {
    const artis = artisRef.current;

    if (!artis || !selectedInfo) {
      return;
    }
    if (selectedInfo.type !== 'text') {
      addLog('⚠️ 批量修改文字属性需要选中一个文本(text)元素');

      return;
    }
    // 组装一条 text 类型 ItemSchema：property 内放一批要同时改的文本属性（文本内容/字号/字重/字体样式/
    const schema = {
      id: selectedInfo.id,
      type: ArtisItemType.TEXT,
      property: {
        text: '批量改字·单条Command',
        fontWeight: spec.TextWeight.bold,
        fontStyle: spec.FontStyle.italic,
        textAlign: spec.TextAlignment.middle,
        color: [255, 100, 233, 1],
        fontFamily: 'WDCH-',
        fontUrl: 'https://gw.alipayobjects.com/hrn/font?bizType=common&fontFamily=WDCH-&text=%E8%AF%B7%E8%BE%93%E5%85%A5%E6%96%87%E6%9C%AC',
      },
    } as ItemSchema;

    artis.command.execute('item.updatePropertyBySchema', { schema });
    refreshSelectedInfo();
    addLog('✏️ 批量修改文字属性：7 个字段（文本/字号/字重/字体样式/对齐/行高/颜色）合并为 1 条 Command（undo/redo 一次性回退）');
  };

  // ===== Frame 布局模式切换（通过 item.updateProperty 命令，支持 undo/redo） =====
  const handleToggleFrameLayoutMode = () => {
    if (!artisRef.current || selectedInfo?.type !== 'frame') {
      return;
    }
    const artis = artisRef.current;
    const currentMode = selectedInfo.layoutMode ?? FrameLayoutMode.FREE;
    const nextMode = currentMode === FrameLayoutMode.AUTO ? FrameLayoutMode.FREE : FrameLayoutMode.AUTO;

    artis.command.execute('frame.layoutMode', { frameId: selectedInfo.id, targetMode: nextMode });
    refreshSelectedInfo();
    addLog(`🔀 画板布局模式: ${currentMode} → ${nextMode}`);
  };

  // ===== 图层操作（通过 Command 执行） =====
  const handleBringToFront = () => {
    if (!artisRef.current || !selectedInfo) {
      return;
    }
    artisRef.current.command.execute('item.reorder', { itemId: selectedInfo.id, reorderType: ReorderType.BRING_TO_FRONT });
    addLog('⬆️ 置顶');
  };

  const handleSendToBack = () => {
    if (!artisRef.current || !selectedInfo) {
      return;
    }
    artisRef.current.command.execute('item.reorder', { itemId: selectedInfo.id, reorderType: ReorderType.SEND_TO_BACK });
    addLog('⬇️ 置底');
  };

  const handleOpenSpriteColorAdjustment = () => {
    const artis = artisRef.current;

    if (!artis || selectedInfo?.type !== ArtisItemType.SPRITE) {
      addLog('⚠️ 调色功能需要选中一个图片元素');

      return;
    }
    state.setSpriteColorAdjustmentTargetId(selectedInfo.id);
  };

  const handleMoveUp = () => {
    if (!artisRef.current || !selectedInfo) {
      return;
    }
    artisRef.current.command.execute('item.reorder', { itemId: selectedInfo.id, reorderType: ReorderType.MOVE_UP });
    addLog('↑ 上移一层');
  };

  const handleMoveDown = () => {
    if (!artisRef.current || !selectedInfo) {
      return;
    }
    artisRef.current.command.execute('item.reorder', { itemId: selectedInfo.id, reorderType: ReorderType.MOVE_DOWN });
    addLog('↓ 下移一层');
  };

  const handleAlign = (type: AlignType, label: string) => {
    if (!artisRef.current) {
      return;
    }
    const ids = getSelectedElementIds();

    if (ids.length < 2) {
      addLog('⚠️ 对齐需至少选中 2 个元素');

      return;
    }
    artisRef.current.command.execute('item.align', { alignType: type, itemIds: ids });
    addLog(`📐 对齐: ${label}`);
  };

  const handleDistribute = (type: DistributeType, label: string) => {
    if (!artisRef.current) {
      return;
    }
    const ids = getSelectedElementIds();

    if (ids.length < 3) {
      addLog('⚠️ 分布需至少选中 3 个元素');

      return;
    }
    artisRef.current.command.execute('item.distribute', { distributeType: type, itemIds: ids });
    addLog(`📊 分布: ${label}`);
  };

  const handleGroup = () => {
    if (!artisRef.current) {
      return;
    }
    const artis = artisRef.current;
    // 实时从 selection 获取选中 ID
    const selectedIds = getSelectedElementIds();

    if (selectedIds.length < 2) {
      addLog('⚠️ 至少选中2个元素才能打组（请先多选）');

      return;
    }
    artis.command.execute('item.group', { childrenIds: selectedIds });
    refreshSelectedInfo();
    addLog(`📦 打组: ${selectedIds.length} 个元素`);
  };

  const handleUngroup = () => {
    if (!artisRef.current) {
      return;
    }
    const artis = artisRef.current;
    // 实时从 selection 获取选中 ID
    const selectedIds = getSelectedElementIds();

    if (selectedIds.length === 0) {
      addLog('⚠️ 未选中元素');

      return;
    }
    const targetId = selectedIds[0];
    const item = artis.store.items.find(i => i.id === targetId);

    if (item?.type !== ArtisItemType.GROUP) {
      addLog('⚠️ 选中元素不是组');

      return;
    }
    artis.command.execute('item.ungroup', { groupId: targetId });
    refreshSelectedInfo();
    addLog('📤 取消打组');
  };

  // ===== 选中元素保存截图（所有元素类型，容器子元素由 IOPlugin 展开）=====
  const handleScreenshotSelection = async () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    // Card 必须走统一截图服务，服务会先把 HTML 栅格化再组装独立场景。
    const selectedIds = getSelectedElementIds();

    if (selectedIds.length === 0) {
      addLog('⚠️ 选中元素中无可截图元素');

      return;
    }
    try {
      const dataUrl = await artis.screenshot.generateByItemIds(selectedIds);

      if (!dataUrl) {
        addLog('❌ 截图失败：无法生成选中元素场景');

        return;
      }
      triggerDownload(dataUrl, `artis-screenshot-${Date.now()}.png`);
      addLog('📸 已保存截图到下载文件夹');
    } catch (e) {
      addLog(`❌ 截图失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // ===== 生成选中 HTML 卡片封面（1000 x 1000，顶部对齐裁剪）=====
  const handleCaptureSelectedCardCover = async () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const selectedId = getSelectedElementIds()[0];
    const selectedItem = selectedId ? artis.store.items.find(item => item.id === selectedId) : undefined;

    if (!selectedId || selectedItem?.type !== ArtisItemType.CARD) {
      addLog('⚠️ 请先选择一个 HTML 卡片');

      return;
    }

    addLog('📸 正在生成 HTML 卡片封面...');
    try {
      const dataUrl = await artis.screenshot.generateByItemIds(selectedId, {
        size: [1000, 1000],
        fit: 'cover',
        position: 'top',
      });

      if (!dataUrl) {
        addLog('❌ HTML 卡片封面生成失败');

        return;
      }
      triggerDownload(dataUrl, `card-thumbnail-${selectedId}.png`);
      addLog('📸 封面生成成功：1000 x 1000');
    } catch (error) {
      addLog(`❌ HTML 卡片封面生成异常：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return {
    handleUpdateProperty, handleApplyFontFamily, handleCreateFontFamilyCallbackScenario, handleInputFontFamilyCallbackScenario,
    handleBatchUpdateTextProperties, handleToggleFrameLayoutMode, handleBringToFront, handleSendToBack, handleMoveUp,
    handleMoveDown, handleOpenSpriteColorAdjustment, handleAlign, handleDistribute, handleGroup, handleUngroup, handleScreenshotSelection,
    handleCaptureSelectedCardCover,
  };
}
