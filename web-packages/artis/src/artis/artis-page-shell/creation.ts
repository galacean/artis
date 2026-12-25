import type { ItemSchema } from '@galacean/artis';
import { Artis, ArtisItemType, buildItemSchemaByCreateType, generateGUID, GeneratorType, FrameLayoutMode, ItemCreateType, OfficialStateId, SceneArtis } from '@galacean/artis';
import type { DesignSystemUiLanguage } from '@galacean/design-system-ui';
import { refreshDesignSystemDemoCards } from '@/ui-design-system/design-system-menu';
import type { DesignSystemDemoScenario } from '@/ui-design-system/design-system-menu';
import { EFFECT_FIXTURES, FRAME_ANIMATION_FIXTURE, firstFixture } from '../dev-fixtures';
import type { HtmlCardScenario } from '../artis-html-card-scenarios';
import { DEBUGGER_SORT_SCHEMAS } from '../artis-page-modules/debugger-sort-fixture';
import type { ArtisPageShellState } from './state';
import { isArtisData, parseItems } from './artis-data';
import { LOADING_TEXT_BY_ELEMENT_TYPE, loadingTextForType } from './helpers';

const ITEMS_JSON_URL = 'https://mdn.alipayobjects.com/shimmer/afts/file/yoDRRKoQtjMAAAAAQSAAAAgAeoLnAQBr';

export function createCreationActions (state: ArtisPageShellState, deps: {
  getSelectedElementIds: () => string[];
  setSelectedElementIds: (ids: string[]) => void;
  refreshItemList: () => void;
  refreshSelectedInfo: () => void;
}) {
  const { artisRef, addLog, designSystemLanguageRef, setActiveFeatureModule, setDesignSystemLanguage, setCreateMenuOpen, setPropertiesSidebarOpen } = state;
  const { artisDataFile, setArtisDataFile, artisDataLoadIdRef } = state;
  const { setSelectedElementIds, refreshItemList, refreshSelectedInfo } = deps;

  const handleCreateFrameAnimation = async () => {
    const artis = artisRef.current;

    setCreateMenuOpen(false);
    if (!artis) {
      return;
    }
    if (artis instanceof SceneArtis && !artis.activeSceneId) {
      addLog('请先加载场景，再创建帧动画');

      return;
    }
    try {
      const position = artis.operations.getPixelPositionByViewPosition(artis.view.center).toArray();
      const command = artis.command.execute('item.createPlaced', {
        schema: {
          type: ArtisItemType.SPRITE,
          name: '帧动画',
          property: { ...FRAME_ANIMATION_FIXTURE, position },
        },
        placement: { mode: 'preserve' },
        select: true,
      });

      artis.states.activate(OfficialStateId.MOVE);
      setPropertiesSidebarOpen(true);
      setActiveFeatureModule('properties');
      refreshSelectedInfo();
      await command.completion;
      if (command.failure || !command.createdId) {
        addLog('❌ 帧动画创建失败');

        return;
      }
      addLog('✅ 帧动画已创建');
    } catch (error) {
      addLog(`❌ 创建帧动画失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const handleAddElement = (elementType: 'image' | 'text' | 'richtext' | 'video' | 'group' | 'generator' | 'effects' | 'frame' | 'card') => {
    if (!artisRef.current) {
      return;
    }

    const artis = artisRef.current;

    if (elementType === 'richtext') {
      if (artis instanceof SceneArtis && !artis.activeScene) {
        addLog('请先加载场景，再创建富文本');

        return;
      }
      const position = artis.operations.getPixelPositionByViewPosition(artis.view.center).toArray();
      const schema = buildItemSchemaByCreateType(ItemCreateType.RICH_TEXT, position, generateGUID());

      if (!schema) {
        return;
      }
      const command = artis.command.execute('item.createPlaced', { schema, select: true });

      if (!command.createdId) {
        addLog('❌ 富文本创建失败');

        return;
      }
      artis.states.activate(OfficialStateId.MOVE);
      setActiveFeatureModule('properties');
      refreshSelectedInfo();
      addLog('✅ 富文本已创建并选中');

      return;
    }
    const schemaMap: Record<string, ItemSchema> = {
      image: {
        type: ArtisItemType.SPRITE,
        name: `图片_${Date.now()}`,
        property: {
          position: [540, 960],
          loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.image },
          image: 'https://mdn.alipayobjects.com/huamei_wspxri/afts/img/A*ezbRQ4BQIZEAAAAAgDAAAAgAenh5AQ/original',
        },
      },
      text: {
        type: ArtisItemType.TEXT,
        name: `文本_${Date.now()}`,
        property: {
          width: 232,
          position: [540, 800],
          text: 'Hello Artis!',
          fontSize: 40,
          fontFamily: 'WDCH-',
          fontUrl: 'https://gw.alipayobjects.com/hrn/font?bizType=common&fontFamily=WDCH-&text=%E8%AF%B7%E8%BE%93%E5%85%A5%E6%96%87%E6%9C%AC',
          lineHeight: 48,
          color: [0, 0, 0, 1],
        },
      },
      video: {
        type: ArtisItemType.VIDEO,
        name: `视频_${Date.now()}`,
        property: {
          position: [540, 960],
          loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.video },
          video: 'https://gw.alipayobjects.com/v/shimmer/afts/video/Ud9-Qpe19oEAAAAASvAAAAgAeoLnAQBr',
        },
      },
      group: {
        type: ArtisItemType.GROUP,
        name: `组_${Date.now()}`,
        property: {
          position: [540, 960],
          children: [],
        },
      },
      generator: {
        type: ArtisItemType.GENERATOR,
        name: `生成器_${Date.now()}`,
        property: {
          width: 300, height: 300, position: [540, 960],
          loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.image },
          generatorType: GeneratorType.IMAGE,
        },
      },
      effects: {
        type: ArtisItemType.EFFECTS,
        name: `动效_${Date.now()}`,
        property: {
          width: 300, height: 300, position: [540, 960],
          loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.effects },
          effects: firstFixture(EFFECT_FIXTURES),
        },
      },
      frame: {
        type: ArtisItemType.FRAME,
        name: `画板_${Date.now()}`,
        property: {
          width: 500, height: 400, position: [540, 960],
          loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.frame },
          layoutMode: FrameLayoutMode.FREE,
          children: [],
        },
      },
      card: {
        type: ArtisItemType.CARD,
        name: `卡片_${Date.now()}`,
        property: {
          width: 350, height: 200, position: [540, 960],
          cardType: 'default',
          autoHeight: false,
          loadingTips: { type: 'text', text: loadingTextForType('card') },
        },
      },
    };

    const schema = schemaMap[elementType];

    if (!schema) {
      return;
    }

    // 通过 CommandService 执行（支持 Undo/Redo）
    artis.command.execute('item.create', { schemas: schema });
    // 选中最后创建的元素
    // const lastItem = artis.store.items[artis.store.items.length - 1]
    // if (lastItem) {
    //   artis.selection.setSelectedItems([lastItem.id])
    // }
    refreshItemList();
    addLog(`✅ ${elementType} 元素已创建（Command）`);
  };

  const handleLoadArtisDataFile = async (file: File) => {
    const loadId = ++artisDataLoadIdRef.current;

    setArtisDataFile(undefined);
    try {
      const content = await file.text();

      if (loadId !== artisDataLoadIdRef.current) { return; }
      const data: unknown = JSON.parse(content);

      if (!isArtisData(data)) {
        throw new Error('请选择 artis.store.toArtisData() 导出的 JSON');
      }
      setArtisDataFile({ name: file.name, data });
      addLog(`✅ 已读取 ${file.name}（${data.items.length} 个元素）`);
    } catch (error) {
      if (loadId === artisDataLoadIdRef.current) {
        addLog(`❌ 读取 ${file.name} 失败（${error instanceof Error ? error.message : String(error)}）`);
      }
    }
  };

  const createItems = async (artis: Artis | SceneArtis, schemas: ItemSchema[], name: string, skipped = 0) => {
    const suffix = skipped ? `，跳过 ${skipped} 个重复 ID` : '';

    if (!schemas.length) {
      addLog(`ℹ️ ${name} 没有待创建的元素${suffix}`);

      return;
    }
    const sceneId = artis instanceof SceneArtis ? artis.activeSceneId : undefined;
    const command = artis.command.execute('item.create', { schemas });

    await command.completion;
    if (artisRef.current !== artis || (artis instanceof SceneArtis && artis.activeSceneId !== sceneId)) { return; }
    const { createdIds, resourceFailures } = command;

    refreshItemList();
    if (createdIds.length > 0) {
      setSelectedElementIds(createdIds);
      artis.operations.viewportFit({ type: 'items', target: createdIds });
    }
    const summary = `${name} 已创建 ${createdIds.length} 个元素${suffix}`;

    addLog(resourceFailures.length ? `⚠️ ${summary}，${resourceFailures.length} 个资源加载失败` : `✅ ${summary}`);
  };

  const handleCreateItemsFromArtisData = async () => {
    const artis = artisRef.current;

    if (!artisDataFile) { return; }
    if (!artis || (artis instanceof SceneArtis && !artis.activeSceneId)) {
      addLog('请先初始化并加载场景，再创建元素');

      return;
    }
    try {
      await createItems(artis, artisDataFile.data.items, artisDataFile.name);
    } catch (error) {
      addLog(`❌ 创建数据失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const handleLoadItemsJson = async () => {
    const artis = artisRef.current;

    if (!artis) {
      addLog('⚠️ 编辑器实例未初始化，无法加载 items.json');

      return;
    }
    if (!(artis instanceof Artis)) {
      addLog('⚠️ items.json 测试案例仅支持编辑器模式');

      return;
    }
    try {
      const response = await fetch(ITEMS_JSON_URL);

      if (!response.ok) {
        throw new Error(`请求失败（HTTP ${response.status}）`);
      }
      const data: unknown = await response.json();

      if (artisRef.current !== artis) { return; }
      const { schemas, skipped } = parseItems(data, new Set(artis.store.items.map(item => item.id)));

      await createItems(artis, schemas, 'items.json', skipped);
    } catch (error) {
      addLog(`❌ items.json 加载失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const handleRunDesignSystemScenario = (scenario: DesignSystemDemoScenario) => {
    const artis = artisRef.current;

    if (!(artis instanceof Artis)) {
      return;
    }

    scenario.run(artis);
    refreshSelectedInfo();
    addLog(`✅ DesignSystem Demo：${scenario.label}`);
  };

  const handleDesignSystemLanguageChange = (language: DesignSystemUiLanguage) => {
    designSystemLanguageRef.current = language;
    setDesignSystemLanguage(language);
    const artis = artisRef.current;
    const refreshedCount = artis instanceof Artis
      ? refreshDesignSystemDemoCards(artis)
      : 0;

    addLog(`🌐 DesignSystem 界面语言：${language === 'zh' ? '中文' : 'English'}（刷新 ${refreshedCount} 张卡片）`);
  };

  const handleAddHtmlCardScenario = (scenario: HtmlCardScenario) => {
    const artis = artisRef.current;

    if (!(artis instanceof Artis)) {
      return;
    }

    const result = artis.command.execute('item.create', { schemas: scenario.createSchema() });
    const cardId = result.createdIds[0];

    if (!cardId) {
      addLog(`❌ ${scenario.label} 创建失败`);

      return;
    }

    if (scenario.fitViewport) {
      artis.operations.viewportFit({ type: 'items', target: [cardId] });
    }
    setSelectedElementIds([cardId]);
    refreshSelectedInfo();
    addLog(`✅ ${scenario.label} 已创建并选中`);
  };

  // 批量创建图片网格（3 张不同素材，1×3 居中）+ 居中大图 + 修改选中贴图
  const handleBatchCreateImages = () => {
    if (!artisRef.current) {
      return;
    }
    const artis = artisRef.current;
    // 三张不同的图片素材
    const imageUrls = [
      'https://mdn.alipayobjects.com/huamei_gejjqs/afts/img/A*OQLuSqD4OaAAAAAAQKAAAAgAeryuAQ/original',
      'https://mdn.alipayobjects.com/huamei_gejjqs/afts/img/A*MWdBQIRn74cAAAAAQHAAAAgAeryuAQ/original',
      'https://mdn.alipayobjects.com/huamei_gejjqs/afts/img/A*z1gITL3eHTkAAAAAQKAAAAgAeryuAQ/original',
    ];
    const cols = 3;
    const itemWidth = 200;
    const itemHeight = 186;
    const gap = 20;
    // position 是视口容器像素坐标：以视口中央为网格中心居中排版（不论容器尺寸/缩放都落中央）。
    // viewportParam 在 artis run 后才刷新；UI 点击时已 run，正常有值，为 0 时用 container 兜底。
    const vp = artis.interaction.viewportParam;
    const centerX = (vp.width || artis.container.offsetWidth) / 2;
    const centerY = (vp.height || artis.container.offsetHeight) / 2;
    const gridWidth = cols * itemWidth + (cols - 1) * gap;
    const gridHeight = itemHeight;
    const startX = centerX - gridWidth / 2;
    const startY = centerY - gridHeight / 2;

    const schemas: ItemSchema[] = imageUrls.map((image, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const posX = startX + col * (itemWidth + gap);
      const posY = startY + row * (itemHeight + gap);

      return {
        type: ArtisItemType.SPRITE,
        name: `批量图片_${i + 1}`,
        property: {
          width: itemWidth,
          height: itemHeight,
          position: [posX, posY],
          loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.image },
          image,
        },
      };
    });

    artis.command.execute('item.create', { schemas });
    refreshItemList();
    addLog(`✅ 批量创建${imageUrls.length}张图片完成（1×${cols} 网格排列，单条 Command）`);
  };

  /** 基于 desktop/debugger-sort.json 创建调试排序案例中的全部元素。 */
  const handleCreateDebuggerSortElements = () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }

    try {
      artis.command.execute('item.create', { schemas: DEBUGGER_SORT_SCHEMAS });
      refreshItemList();
      addLog(`✅ 调试排序案例创建完成（${DEBUGGER_SORT_SCHEMAS.length} 个元素，保留原始顺序）`);
    } catch (error) {
      addLog(`❌ 调试排序案例创建失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const handleCreateCenteredImage = () => {
    if (!artisRef.current) {
      return;
    }
    const artis = artisRef.current;
    // position 取视口容器像素坐标中心（与批量创建同源），size 为 [1080, 1920]
    const vp = artis.interaction.viewportParam;
    const centerX = (vp.width || artis.container.offsetWidth) / 2;
    const centerY = (vp.height || artis.container.offsetHeight) / 2;

    const schema: ItemSchema = {
      type: ArtisItemType.SPRITE,
      name: `居中图片_${Date.now()}`,
      property: {
        width: 1080,
        height: 1920,
        position: [centerX, centerY],
        loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.image },
        image: 'https://mdn.alipayobjects.com/huamei_wspxri/afts/img/A*zctjSrgu6QkAAAAASGAAAAgAenh5AQ/original',
      },
    };

    artis.command.execute('item.create', { schemas: schema });
    refreshItemList();
    addLog(`✅ 居中图片已创建（位置 [${centerX.toFixed(0)}, ${centerY.toFixed(0)}]，尺寸 1080×1920）`);
  };

  return {
    handleAddElement, handleCreateFrameAnimation, handleRunDesignSystemScenario, handleDesignSystemLanguageChange, handleAddHtmlCardScenario,
    handleBatchCreateImages, handleCreateDebuggerSortElements, handleCreateCenteredImage, handleLoadItemsJson,
    handleLoadArtisDataFile, handleCreateItemsFromArtisData,
  };
}
