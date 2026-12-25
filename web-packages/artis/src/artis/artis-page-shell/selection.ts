import { Artis, ArtisItemType, ItemCreateType, spec, Vector2 } from '@galacean/artis';
import type { FrameLayoutMode, LoadingTipsOptions } from '@galacean/artis';
import { ToolbarCropIcon, ToolbarFrameIcon, ToolbarHandIcon, ToolbarMaskIcon, ToolbarMoveIcon, ToolbarScaleIcon, ToolbarTextIcon } from '../artis-page-controls';
import { getCreateToolIconKind } from '../artis-page-controls/constants';
import type { CreateMenuItem } from '../artis-page-controls/types';
import type { ElementListItem } from '../artis-page-modules';
import type { LoadingDemoContent } from '../artis-page-modules/loading-module';
import type { ArtisInstance } from './helpers';
import type { ArtisPageShellState } from './state';
import { getRichTextSelection, readRichTextInlineFields } from './rich-text-properties';

const RUNTIME_TYPE_NAMES = new Map(Object.entries(spec.ItemType).map(([name, type]) => [type, name]));

export function createSelectionActions (state: ArtisPageShellState) {
  const {
    artisRef, artisInstance, selectedIds, setActiveFeatureModule, setCreateType, setCreateMenuOpen, createType, addLog,
    loadingTipText, loadingTipPositionEnabled, loadingTipPositionX, loadingTipPositionY, loadingGizmoTargetId,
    setLoadingGizmoTargetId, textEditContent, setItemList, setSelectedIds, setCollapsedIds, setSelectedInfo,
    setEditProps,
    refreshItemListRef, refreshSelectedInfoRef, getSelectedElementIdsRef,
  } = state;

  // Bottom toolbar state mapping.
  const STATE_TOOLS = [
    { id: 'move', label: 'Move', icon: ToolbarMoveIcon },
    { id: 'hand', label: 'Hand tool', icon: ToolbarHandIcon },
    { id: 'imageExpand', label: '图片扩展', icon: ToolbarScaleIcon },
    { id: 'imageCut', label: '图片裁剪', icon: ToolbarCropIcon },
    { id: 'imageTextEdit', label: '精准改字', icon: ToolbarTextIcon },
    { id: 'imageMask', label: '蒙版绘制', icon: ToolbarMaskIcon },
    { id: 'itemCreate', label: 'Create', icon: ToolbarFrameIcon },
  ] as const;

  const CREATE_MENU_ITEMS: CreateMenuItem[] = [
    { type: ItemCreateType.FRAME, label: 'Frame', icon: 'frame' },
    { type: ItemCreateType.TEXT, label: 'Text', icon: 'text' },
    { type: ItemCreateType.RICH_TEXT, label: '富文本', icon: 'richtext' },
    { type: ItemCreateType.IMAGE_GENERATOR, label: 'Image', icon: 'image' },
    { type: ItemCreateType.VIDEO_GENERATOR, label: 'Video', icon: 'video' },
  ];

  // 切到精准改字(imageTextEdit)时，从选中元素的 spriteText 属性恢复 Gizmo 的 result/param。
  // 进入编辑态时按元素属性初始化结果，无属性或无选中元素时清空。
  const initSpriteTextEditFromSelection = () => {
    const artis = artisRef.current;
    const gizmo = artis?.gizmoManager.get('sprite-text-edit');

    if (!artis || !gizmo) {
      return;
    }
    gizmo.clearResultData();
    const elementId = getSelectedElementIds()[0];

    if (!elementId) {
      return;
    }
    // gizmo 内部按 instanceId(=getInstanceId) 比对 player item，Artis(RegistryIdentityStrategy) 下
    // elementId ≠ instanceId，故业务侧须先 toVfxItemId 翻译再下发（SceneArtis identity 直返原值）。
    const instanceId = artis.item.toVfxItemId(elementId);

    // 与 SpriteTextInitInfo（gizmo initResult 期望形状）结构一致的读写类型。
    type SpriteTextEditInfo = {
      hasChanged: boolean;
      text: string;
      box: [spec.vec2, spec.vec2, spec.vec2, spec.vec2];
    };

    let infos = artis.item.getArtisItem(elementId)?.getExtension('spriteText') as SpriteTextEditInfo[] | undefined;
    const originBox = artis.item.getViewBox(elementId);

    if (!infos?.length) {
      // 从元素投影派生视图包围盒作为 originBox。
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
      infos = spriteTextInfos;
    }

    if (!Array.isArray(infos) || infos.length === 0) {
      return;
    }
    gizmo.initResult([{ id: instanceId, originBox, info: infos }]);
    addLog(`✏️ 已从元素 spriteText 属性恢复 ${infos.length} 个改字片段`);
  };

  const handleSwitchState = (stateId: string) => {
    if (!artisRef.current) {
      return;
    }
    setCreateMenuOpen(false);
    setActiveFeatureModule('properties');
    artisRef.current.states.activate(stateId);
    if (stateId === 'itemCreate') {
      setCreateType(artisRef.current.gizmoManager.get('item-create')?.createType ?? 'none');
    } else {
      setCreateType('none');
    }
    refreshSelectedInfo();
    addLog(`🔄 状态切换: ${stateId}`);
    // 切到精准改字：新 Gizmo 实例需按元素 spriteText 属性重新初始化 result/param
    if (stateId === 'imageTextEdit') {
      initSpriteTextEditFromSelection();
    }
  };

  const DEFAULT_CREATE_MENU_ITEM: CreateMenuItem = { type: ItemCreateType.FRAME, label: 'Frame', icon: 'frame' };

  const getCreateMenuItem = (type: string | undefined): CreateMenuItem | undefined => (
    CREATE_MENU_ITEMS.find(item => item.type === type)
  );

  const getCurrentCreateMenuItem = (): CreateMenuItem => (
    getCreateMenuItem(createType)
    ?? getCreateMenuItem(artisRef.current?.gizmoManager.get('item-create')?.createType)
    ?? DEFAULT_CREATE_MENU_ITEM
  );

  const applyCreateTool = (item: CreateMenuItem, logMessage?: string) => {
    if (!artisRef.current) {
      return;
    }
    setActiveFeatureModule('create');
    artisRef.current.states.activate('itemCreate');
    const gizmo = artisRef.current.gizmoManager.get('item-create');

    if (gizmo) {
      gizmo.createType = item.type;
    }
    setCreateType(item.type);
    setCreateMenuOpen(false);
    refreshSelectedInfo();
    if (logMessage) {
      addLog(logMessage);
    }
  };

  const handleActivateCreateTool = () => {
    applyCreateTool(getCurrentCreateMenuItem());
  };

  const handleSelectCreateTool = (type: ItemCreateType, label: string) => {
    const item = getCreateMenuItem(type) ?? { type, label, icon: getCreateToolIconKind(type) };

    applyCreateTool(item, `创建类型选择: ${label}`);
  };

  // 双ID映射边界翻译：selection.selectedIds 返回 Player 维度 instanceId，而 store 与命令层用 elementId。
  // Artis 模式下两者分离，读选中元素（查 store / 传命令）需先翻成 elementId；写回选中需翻成 instanceId。
  // SceneArtis（IdentityStrategy）折叠，toElementId/toVfxItemId 走 identity 直返原值，不影响。
  const getSelectedElementIds = (): string[] => {
    const artis = artisRef.current;

    if (!artis) {
      return [];
    }

    return artis.selection.selectedIds.map(id => artis.item.toElementId(id));
  };

  const canCreateLoadingTarget = Boolean(artisInstance && (artisInstance instanceof Artis || artisInstance.activeScene));

  const handleCreateLoadingTarget = async (content: LoadingDemoContent): Promise<void> => {
    const artis = artisRef.current;

    if (!artis || !(artis instanceof Artis) && !artis.activeScene) {
      return;
    }
    try {
      const position = artis.operations.getPixelPositionByViewPosition(artis.view.center).toArray();
      const command = artis.command.execute('item.createPlaced', {
        schema: {
          type: ArtisItemType.SHAPE,
          name: 'Loading SVG 示例目标',
          property: { position, width: 240, height: 160, shape: { type: 'rect' }, fill: [219, 234, 254, 1], stroke: [96, 165, 250, 1] },
        },
        select: true,
      });

      await command.completion;
      if (artisRef.current === artis && command.createdId && artis.item.getArtisItem(command.createdId)) {
        await applyLoadingGizmo(content, 'open', command.createdId);
      }
    } catch (error) {
      addLog(`❌ 创建 Loading SVG 示例目标失败：${String(error)}`);
    }
  };

  const getLoadingTip = (artis: ArtisInstance, id: string) => artis.editor2D.getLoadingManager().get(artis.item.toVfxItemId(id));

  const getActiveLoadingTarget = (artis: ArtisInstance, selectedId?: string): string | undefined => {
    if (selectedId && getLoadingTip(artis, selectedId)) {
      return selectedId;
    }

    return loadingGizmoTargetId && getLoadingTip(artis, loadingGizmoTargetId) ? loadingGizmoTargetId : undefined;
  };

  const hasActiveLoadingGizmo = Boolean(artisInstance && getActiveLoadingTarget(artisInstance, selectedIds[0]));

  const applyLoadingGizmo = async (content: LoadingDemoContent, action: 'open' | 'update', selectedId = getSelectedElementIds()[0]): Promise<void> => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const targetId = action === 'open' ? selectedId : getActiveLoadingTarget(artis, selectedId);

    if (!targetId) {
      return;
    }
    const position = loadingTipPositionEnabled ? new Vector2(loadingTipPositionX, loadingTipPositionY) : undefined;
    const options: LoadingTipsOptions = content.type === 'image'
      ? { type: 'image', imageType: 'svg', url: content.url, iconSize: content.iconSize, fallbackText: loadingTipText, position }
      : { type: 'text', text: loadingTipText, position };

    try {
      const ready = action === 'open'
        ? artis.operations.openLoadingGizmo(targetId, options)
        : artis.operations.updateLoadingGizmo(targetId, options);

      setLoadingGizmoTargetId(targetId);
      await ready;
      if (artisRef.current === artis && getLoadingTip(artis, targetId)) {
        addLog(`⏳ Loading Gizmo 已${action === 'open' ? '显示' : '更新'}：${targetId}`);
      }
    } catch (error) {
      // 保留 SDK 投影的回退文字，允许直接更新为可用的 SVG。
      addLog(`❌ Loading Gizmo ${action === 'open' ? '显示' : '更新'}失败：${String(error)}`);
    }
  };

  const handleOpenLoadingGizmo = (content: LoadingDemoContent): void => { void applyLoadingGizmo(content, 'open'); };
  const handleUpdateLoadingGizmo = (content: LoadingDemoContent): void => { void applyLoadingGizmo(content, 'update'); };

  const handleCloseLoadingGizmo = (): void => {
    const artis = artisRef.current;
    const targetId = artis && getActiveLoadingTarget(artis, getSelectedElementIds()[0]);

    if (!artis || !targetId) {
      addLog('⚠️ 没有可关闭的 Loading Gizmo 目标');

      return;
    }
    artis.operations.closeLoadingGizmo(targetId);
    if (loadingGizmoTargetId === targetId) {
      setLoadingGizmoTargetId(undefined);
    }
    addLog(`✅ Loading Gizmo 已关闭: ${targetId}`);
  };

  /** 按元素ID 选中元素（走 selection.set command，注册处已内置 elementId→instanceId 翻译，支持撤销/重做） */
  const setSelectedElementIds = (ids: string[]): void => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    artis.command.execute('selection.set', { newSelectedIds: ids });
  };

  // 刷新元素数据列表 + 选中态（用于左侧可收缩列表）
  const refreshItemList = () => {
    if (!artisRef.current) {
      setItemList([]);
      setSelectedIds([]);

      return;
    }
    const artis = artisRef.current;
    const items: ElementListItem[] = artis.store.items.map(item => ({
      id: item.id,
      name: item.name,
      type: item.type,
      parentId: item.parentId,
      visible: item.visible,
      selectionId: item.id,
    }));

    const storeIds = new Set(items.map(item => item.id));
    const listedIds = new Set(storeIds);

    for (const item of artis.store.items) {
      if (item.type !== ArtisItemType.EFFECTS) {
        continue;
      }
      const children = artis.operations.getEffectsChildren(item.id);
      const childIds = new Set(children.map(child => child.getInstanceId()));

      for (const child of children) {
        const id = child.getInstanceId();

        if (listedIds.has(id) || storeIds.has(artis.item.toElementId(id))) {
          continue;
        }
        const parentRuntimeId = child.parent?.getInstanceId();
        const parentElementId = parentRuntimeId ? artis.item.toElementId(parentRuntimeId) : undefined;

        items.push({
          id,
          name: child.name || id,
          type: RUNTIME_TYPE_NAMES.get(child.type) ?? 'node',
          parentId: parentElementId && storeIds.has(parentElementId)
            ? parentElementId
            : parentRuntimeId && childIds.has(parentRuntimeId) ? parentRuntimeId : item.id,
          runtimeOnly: true,
        });
        listedIds.add(id);
      }
    }
    setItemList(items);
    setSelectedIds(getSelectedElementIds().filter(id => storeIds.has(id)));
  };

  const handleSelectItemFromList = (id: string) => {
    if (!artisRef.current) {
      return;
    }
    setSelectedElementIds([id]);
    refreshItemList();
  };

  const handleToggleItemVisibility = (id: string): void => {
    const artis = artisRef.current;
    const item = artis?.item.getArtisItem(id);

    if (!artis || !item) {
      return;
    }
    try {
      artis.operations.clearHoverItem();
      artis.operations.setItemVisibility(artis.item.collectItemsWithChildren([id]), !item.visible);
    } catch (error) {
      addLog(`❌ 切换元素显隐失败（${item.name}） ${String(error)}`);
    }
  };

  const toggleNodeCollapse = (id: string) => {
    setCollapsedIds(prev => {
      const next = new Set(prev);

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });
  };

  const refreshSelectedInfo = () => {
    refreshItemList();
    if (!artisRef.current) {
      setSelectedInfo(null);
      setEditProps({});

      return;
    }
    const ids = getSelectedElementIds();

    if (ids.length !== 1) {
      setSelectedInfo(null);
      setEditProps({});

      return;
    }
    const item = artisRef.current.store.items.find(i => i.id === ids[0]);

    if (!item) {
      setSelectedInfo(null);
      setEditProps({});

      return;
    }
    setSelectedInfo({
      id: item.id,
      width: item.property.width,
      height: item.property.height,
      rotation: item.property.rotation?.[2] ?? 0,
      name: item.name,
      type: item.type,
      layoutMode: item.type === ArtisItemType.FRAME

        ? ((item.property as Record<string, unknown>).layoutMode as FrameLayoutMode | undefined)
        : undefined,
    });
    // 根据类型提取可编辑属性（覆盖各元素类型的全部属性，供面板显示）
    const position = item.property.position ?? [0, 0];
    const scaleArr = (item.property as { scale?: [number, number] }).scale ?? [1, 1];
    const anyProp = item.property as Record<string, unknown>;
    const loadingTips = item.property.loadingTips;
    const props: Record<string, string> = {
      // 元素名称通过 operations.setItemName 更新
      name: item.name,
      // 公共变换（所有元素）
      width: String(item.property.width),
      height: String(item.property.height),
      rotation: String(item.property.rotation?.[2] ?? 0),
      positionX: String(position[0]),
      positionY: String(position[1]),
      scaleX: String(scaleArr[0]),
      scaleY: String(scaleArr[1]),
      loadingTipText: (loadingTips?.type === 'image' ? loadingTips.fallbackText : loadingTips?.text) ?? '',
    };
    // vec4 → "r,g,b,a"（0~1）字符串
    const vec4ToStr = (v: unknown, fallback = '0,0,0,1'): string => {
      if (Array.isArray(v) && v.length === 4) {
        return (v as number[]).join(',');
      }

      return fallback;
    };
    // 标量/枚举值 → 字符串（限定基本类型，避免 no-base-to-string 对 unknown 的告警）
    const toStr = (v: unknown, fallback: string): string => {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        return String(v);
      }

      return fallback;
    };

    switch (item.type) {
      case ArtisItemType.RICH_TEXT: {
        const property = item.property;
        const range = getRichTextSelection(artisRef.current, item.id);
        const styles = readRichTextInlineFields(property, range);

        if (range) {
          setEditProps(styles);

          return;
        }

        Object.assign(props, {
          text: property.text,
          fontFamily: property.fontFamily,
          fontUrl: property.fontUrl ?? '',
          textAlign: String(property.textAlign ?? spec.TextAlignment.left),
          textVerticalAlign: String(property.textVerticalAlign ?? spec.TextVerticalAlign.middle),
          lineHeight: String(property.lineHeight ?? 0.571),
          letterSpacing: String(property.letterSpacing ?? 0),
          textOverflow: String(property.textOverflow),
          wrapEnabled: String(property.wrapEnabled),
          autoResize: String(property.autoResize),
          ...styles,
        });

        break;
      }
      case ArtisItemType.TEXT: {

        props.text = String(anyProp.text ?? '');
        props.fontSize = toStr(anyProp.fontSize, '24');

        props.fontFamily = String(anyProp.fontFamily ?? '');

        props.fontUrl = String(anyProp.fontUrl ?? '');

        props.fontWeight = String(anyProp.fontWeight ?? 'normal');

        props.fontStyle = String(anyProp.fontStyle ?? 'normal');
        props.textAlign = toStr(anyProp.textAlign, '0');
        props.lineHeight = toStr(anyProp.lineHeight, '1');
        props.letterSpacing = toStr(anyProp.letterSpacing, '0');
        props.color = vec4ToStr(anyProp.color);
        props.outlineColor = vec4ToStr(anyProp.outlineColor);
        props.outlineWidth = toStr(anyProp.outlineWidth, '0');
        props.outlineEnabled = toStr(anyProp.outlineEnabled, 'false');

        break;
      }
      case ArtisItemType.SPRITE: {

        props.image = String(anyProp.image ?? '');
        props.sizeMode = toStr(anyProp.sizeMode, 'fixed');

        break;
      }
      case ArtisItemType.VIDEO: {

        props.videoUrl = String(anyProp.video ?? '');
        props.sizeMode = toStr(anyProp.sizeMode, 'fixed');
        props.muted = toStr(anyProp.muted, 'true');
        props.transparent = toStr(anyProp.transparent, 'false');
        props.playbackRate = toStr(anyProp.playbackRate, '1');
        props.volume = toStr(anyProp.volume, '0');

        break;
      }
      case ArtisItemType.GENERATOR: {
        props.generatorType = toStr(anyProp.generatorType, 'image');

        break;
      }
      case ArtisItemType.EFFECTS: {

        props.effects = String(anyProp.effects ?? '');
        props.autoFit = toStr(anyProp.autoFit, 'false');

        break;
      }
      case ArtisItemType.FRAME: {
        props.layoutMode = toStr(anyProp.layoutMode, 'free');

        break;
      }
      case ArtisItemType.GROUP:
      case ArtisItemType.CARD:
        // group/card 的核心属性为结构化（children / html 等），由专用命令编辑，
        // 这里仅展示公共变换，结构信息在元素列表中查看。
        break;
      default:
        break;
    }
    setEditProps(props);
  };

  refreshItemListRef.current = refreshItemList;
  refreshSelectedInfoRef.current = refreshSelectedInfo;
  getSelectedElementIdsRef.current = getSelectedElementIds;

  return {
    STATE_TOOLS, CREATE_MENU_ITEMS, getCurrentCreateMenuItem, initSpriteTextEditFromSelection, handleSwitchState, handleActivateCreateTool, handleSelectCreateTool,
    getSelectedElementIds, setSelectedElementIds, canCreateLoadingTarget, hasActiveLoadingGizmo, handleCreateLoadingTarget,
    handleOpenLoadingGizmo, handleUpdateLoadingGizmo, handleCloseLoadingGizmo,
    refreshItemList, handleSelectItemFromList, handleToggleItemVisibility, toggleNodeCollapse, refreshSelectedInfo,
  };
}
