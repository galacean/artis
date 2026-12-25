import type { ItemSchema, LoadingTips, SpriteItemSchema } from '@galacean/artis';
import { ArtisItemType, GeneratorType, FrameLayoutMode } from '@galacean/artis';
import type { ArtisPageShellState } from './state';
import { LOADING_TEXT_BY_ELEMENT_TYPE } from './helpers';

function withDefaultLoadingTip (tips: LoadingTips | undefined, text: string): LoadingTips {
  if (tips?.type === 'image' && tips.fallbackText === undefined) {
    return { ...tips, fallbackText: text };
  }

  return tips ?? { type: 'text', text };
}

export function createResourceExtraActions (state: ArtisPageShellState, deps: {
  getSelectedElementIds: () => string[];
  setSelectedElementIds: (ids: string[]) => void;
  refreshItemList: () => void;
  handleCreateFromLocalImage: (file: File) => Promise<void>;
  handleCreateFromLocalVideo: (file: File) => Promise<void>;
}) {
  const { artisRef, addLog, localReplaceImageUrl } = state;
  const { getSelectedElementIds, refreshItemList, handleCreateFromLocalImage, handleCreateFromLocalVideo } = deps;

  const performSwitchImageHistoried = async (elementId: string, newUrl: string) => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    if (!newUrl) {
      addLog('⚠️ 未指定换源网络地址，跳过');

      return;
    }
    const item = artis.store.items.find(i => i.id === elementId);

    if (!item?.property || (item.property as { image?: unknown }).image === newUrl) {
      addLog('ℹ️ 当前贴图已是该地址，跳过');

      return;
    }
    addLog('🔁 静默换源中（不进 loading、不入历史）…');
    try {
      // item.replaceSource：框架静默换源 command，execute fire replaceSourceSilent，不入 History、不可 undo/redo。
      artis.command.execute('item.replaceSource', { itemId: elementId, newUrl });
      addLog('✅ 静默换源已发起（不入 History、不可 undo/redo；失败可由 artis.item.getLoadError 观测）');
      refreshItemList();
    } catch (e) {
      addLog(`❌ 换源失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  /** 「切换选中图片到输入地址(入史·无loading)」按钮入口 */
  const handleSwitchSelectedImageHistoried = () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const id = getSelectedElementIds().find(eid => {
      const it = artis.store.items.find(i => i.id === eid);

      return it?.type === ArtisItemType.SPRITE;
    });

    if (!id) {
      addLog('⚠️ 请先选中一个图片(sprite)元素');

      return;
    }
    void performSwitchImageHistoried(id, localReplaceImageUrl);
  };

  // file input onChange 桥
  const handleLocalImagePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];

    if (file) {
      void handleCreateFromLocalImage(file);
    }
    e.target.value = ''; // 允许重复选同一文件
  };
  const handleLocalVideoPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];

    if (file) {
      void handleCreateFromLocalVideo(file);
    }
    e.target.value = '';
  };

  // 批量拓扑序创建：故意以「父在前、子在后」乱序传入嵌套结构（frame 套 group 套两张图片），
  // 验证 item.create 命令层按「先子后父」拓扑序执行——子元素先建，容器后建才能正确挂载 children。
  const handleBatchCreateNestedTopo = () => {
    if (!artisRef.current) {
      return;
    }
    const artis = artisRef.current;
    const vp = artis.interaction.viewportParam;
    const centerX = (vp.width || artis.container.offsetWidth) / 2;
    const centerY = (vp.height || artis.container.offsetHeight) / 2;

    // 固定 id 便于在 schemas 里互相引用 children；命令层会按这些引用算拓扑序
    const leafAId = 'topo-leaf-a';
    const leafBId = 'topo-leaf-b';
    const groupId = 'topo-group';
    const frameId = 'topo-frame';

    const leafW = 160;
    const leafH = 150;
    const gap = 20;
    // 两个叶子并排，居中
    const leavesStartX = centerX - (2 * leafW + gap) / 2;
    const leafPosY = centerY - leafH / 2;

    const leafAProperty: SpriteItemSchema['property'] = {
      width: leafW, height: leafH,
      position: [leavesStartX, leafPosY],
      loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.image },
      image: 'https://mdn.alipayobjects.com/huamei_gejjqs/afts/img/A*OQLuSqD4OaAAAAAAQKAAAAgAeryuAQ/original',
    };
    const leafBProperty: SpriteItemSchema['property'] = {
      width: leafW, height: leafH,
      position: [leavesStartX + leafW + gap, leafPosY],
      loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.image },
      image: 'https://mdn.alipayobjects.com/huamei_gejjqs/afts/img/A*MWdBQIRn74cAAAAAQHAAAAgAeryuAQ/original',
    };

    // 故意乱序：frame（最外）→ group → 叶子B → 叶子A
    // 正确拓扑执行序应为：叶子A → 叶子B → group → frame
    const schemas: ItemSchema[] = [
      {
        type: ArtisItemType.FRAME,
        id: frameId,
        name: '拓扑画板',
        property: {
          width: 2 * leafW + gap * 3,
          height: leafH + gap * 2,
          position: [centerX, centerY],
          loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.frame },
          layoutMode: FrameLayoutMode.FREE,
          children: [groupId],
        },
      },
      {
        type: ArtisItemType.GROUP,
        id: groupId,
        name: '拓扑编组',
        property: {
          position: [centerX, centerY],
          children: [leafAId, leafBId],
        },
      },
      {
        type: ArtisItemType.SPRITE,
        id: leafBId,
        name: '拓扑叶子B',
        property: leafBProperty,
      },
      {
        type: ArtisItemType.SPRITE,
        id: leafAId,
        name: '拓扑叶子A',
        property: leafAProperty,
      },
    ];

    try {
      // commandService.execute 返回 Command；buildOrder 是 ItemCreateCommand 的 getter，
      const command = artis.command.execute('item.create', { schemas }) as unknown as { createdIds: string[]; buildOrder?: number[] };

      refreshItemList();
      const buildIds = command.buildOrder ?? [];
      const orderDesc = buildIds.map(i => schemas[i]?.id).join(' → ');

      addLog(`✅ 批量拓扑创建完成（嵌套 frame→group→2图片，乱序输入）。真实执行序：${orderDesc}`);
    } catch (e) {
      addLog(`❌ 批量拓扑创建失败：${(e as Error).message}`);
    }
  };

  const handleChangeSelectedImage = () => {
    if (!artisRef.current) {
      return;
    }
    const artis = artisRef.current;
    const selectedIds = getSelectedElementIds();

    if (selectedIds.length === 0) {
      addLog('⚠️ 请先选中一个图片元素');

      return;
    }
    const newImageUrl = 'https://mdn.alipayobjects.com/huamei_wspxri/afts/img/A*dtf6TIsZFbkAAAAAReAAAAgAenh5AQ/original';
    let count = 0;

    for (const id of selectedIds) {
      const item = artis.store.items.find(i => i.id === id);

      if (item?.type === ArtisItemType.SPRITE) {
        artis.item.updateItemLoadingTips(id, withDefaultLoadingTip(item.property.loadingTips, LOADING_TEXT_BY_ELEMENT_TYPE.image));
        artis.command.execute('sprite.setSource', { itemId: id, newImageUrl });
        count++;
      }
    }
    addLog(`✅ 已修改 ${count} 个选中图片元素的贴图（Command）`);
  };

  // ===== 从 dev-fixtures 切换选中元素资源（image/video/effects）=====
  // 走 item.updateProperty Command（与 sdk.setItemProperty 同路径，支持撤销 + 资源刷新）
  const handleSwitchSelectedResource = (kind: 'image' | 'video' | 'effects', url: string, label: string) => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const ids = getSelectedElementIds();

    if (ids.length === 0) {
      addLog('⚠️ 请先选中元素');

      return;
    }
    const expectedType = kind === 'image' ? ArtisItemType.SPRITE : kind === 'video' ? ArtisItemType.VIDEO : ArtisItemType.EFFECTS;
    const typeName = kind === 'image' ? '图片' : kind === 'video' ? '视频' : '动效';
    let count = 0;

    for (const id of ids) {
      const item = artis.store.items.find(i => i.id === id);

      if (item?.type === expectedType) {
        artis.command.execute('item.updateProperty', {
          itemId: id,
          property: {
            loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE[kind] },
            [kind]: url,
          },
        });
        count++;
      }
    }
    addLog(count ? `✅ 已把 ${count} 个选中${typeName}元素的 ${kind} 切换为「${label}」(fixtures)` : `⚠️ 选中元素中无${typeName}元素`);
  };

  // ===== 从 dev-fixtures 创建动效元素（指定一个 effects fixture）=====
  const handleCreateEffectsFromFixture = (url: string, label: string) => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const schema: ItemSchema = {
      type: ArtisItemType.EFFECTS,
      name: `${label}_${Date.now()}`,
      property: {
        position: [540, 960],
        loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.effects },
        effects: url,
      },
    };

    artis.command.execute('item.create', { schemas: schema });
    addLog(`✅ 已创建动效元素「${label}」(fixtures)`);
  };

  // ===== 从 dev-fixtures 创建生成器元素（图片/视频生成器）=====
  // 生成器本身不承载资源，需配合「设置生成器资源」拿到资源后转为 sprite/video 元素（见下）。
  const handleAddGenerator = (generatorType: GeneratorType) => {
    if (!artisRef.current) {
      return;
    }
    const artis = artisRef.current;
    const isVideo = generatorType === GeneratorType.VIDEO;
    const schema: ItemSchema = {
      type: ArtisItemType.GENERATOR,
      name: `${isVideo ? '视频' : '图片'}生成器_${Date.now()}`,
      property: {
        width: 300, height: 300, position: [540, 960],
        loadingTips: { type: 'text', text: isVideo ? LOADING_TEXT_BY_ELEMENT_TYPE.video : LOADING_TEXT_BY_ELEMENT_TYPE.image },
        generatorType,
      },
    };

    artis.command.execute('item.create', { schemas: schema });
    refreshItemList();
    addLog(`✅ ${isVideo ? '视频' : '图片'}生成器已创建（Command）— 选中后可设置资源`);
  };

  // ===== 设置生成器资源（从 dev-fixtures 选择）=====
  const handleSetGeneratorResource = (kind: 'image' | 'video', url: string, label: string) => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const ids = getSelectedElementIds();

    if (ids.length === 0) {
      addLog('⚠️ 请先选中一个生成器元素');

      return;
    }
    const expectedGenType = kind === 'image' ? GeneratorType.IMAGE : GeneratorType.VIDEO;
    const typeName = kind === 'image' ? '图片' : '视频';
    let count = 0;
    const newIds: string[] = [];

    for (const id of ids) {
      const item = artis.store.items.find(i => i.id === id);

      if (item?.type !== ArtisItemType.GENERATOR) {
        continue;
      }
      // 校验 generatorType 匹配，避免给图片生成器设视频资源 / 反之
      const genType = (item as { generatorType?: GeneratorType }).generatorType;

      if (genType !== expectedGenType) {
        continue;
      }
      artis.item.updateItemLoadingTips(id, withDefaultLoadingTip(item.property.loadingTips, LOADING_TEXT_BY_ELEMENT_TYPE[kind]));
      const cmd = artis.command.execute('item.setGeneratorResource', { itemId: id, resourceUrl: url }) as
        { currentItemId?: string } | undefined;

      count++;
      newIds.push((cmd?.currentItemId) ? cmd.currentItemId : id);
    }
    refreshItemList();
    // generator 转换为 sprite/video 后 id（SceneArtis 下）可能变化，重选转换后的元素便于续测
    if (newIds.length) {
      artis.selection?.setSelectedItems?.(newIds);
    }
    addLog(count
      ? `✅ 已把 ${count} 个选中${typeName}生成器的资源设为「${label}」(fixtures) → 转为${typeName}元素`
      : `⚠️ 选中元素中无${typeName}生成器（generatorType=${kind}）`);
  };

  return {
    handleSwitchSelectedImageHistoried, handleBatchCreateNestedTopo, handleChangeSelectedImage,
    handleSwitchSelectedResource, handleCreateEffectsFromFixture, handleAddGenerator, handleSetGeneratorResource,
    handleLocalImagePicked, handleLocalVideoPicked,
  };
}
