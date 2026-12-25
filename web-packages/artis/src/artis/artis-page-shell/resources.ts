import type { DragEvent } from 'react';
import type { ItemSchema, SpriteItemSchema } from '@galacean/artis';
import { Artis, ArtisItemType, Vector2, generateGUID } from '@galacean/artis';
import { IMAGE_FIXTURES, VIDEO_FIXTURES, EFFECT_FIXTURES, firstFixture } from '../dev-fixtures';
import type { ArtisPageShellState } from './state';
import { LOADING_TEXT_BY_ELEMENT_TYPE, fileToDataURL, fileToBlobURL, getImageSize } from './helpers';

/** 拖入图片的宽高最多占当前视口对应尺寸的比例，大于原图时不放大。 */
const DROP_IMAGE_MAX_VIEWPORT_RATIO = 0.6;

/**
 * @internal
 * 为演示页创建图片、视频和动效的本地导入、画布拖入及换源操作。
 * @param state 当前页面状态、Artis 实例引用和日志入口
 * @param deps 选区读写及元素列表刷新回调
 * @returns 供页面资源面板和画布事件调用的操作集合
 */
export function createResourceActions (state: ArtisPageShellState, deps: {
  /** 获取当前选中元素的业务 ID。 */
  getSelectedElementIds: () => string[];
  /** 按业务 ID 更新选区。 */
  setSelectedElementIds: (ids: string[]) => void;
  /** 从当前实例重新读取元素列表。 */
  refreshItemList: () => void;
}) {
  const { artisRef, addLog, replaceTimerRef, localReplaceImageUrl, selectedIds } = state;
  const { setSelectedElementIds, refreshItemList } = deps;

  /**
   * @internal
   * 将本地图片转为 Data URL 创建元素，并在 3 秒后发起指定网络地址的静默换源。
   * 创建操作可撤销，后续 item.replaceSource 换源不写入历史；旧定时器会被替换。
   * @param file 待导入的本地图片文件
   * @returns 完成本地文件读取及创建命令派发的 Promise
   */
  const handleCreateFromLocalImage = async (file: File) => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    try {
      const dataUrl = await fileToDataURL(file);
      const schema: ItemSchema = {
        type: ArtisItemType.SPRITE,
        name: `本地图片_${Date.now()}`,
        property: {
          position: [540, 960],
          loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.image },
          image: dataUrl, // base64：换源前图层保存的就是 base64 而非本地地址
        },
      };
      // commandService.execute 返回 ItemCreateCommand；createdIds[0] 为同步捕获的真实 elementId
      const cmd = artis.command.execute('item.create', { schemas: schema }) as unknown as { createdIds?: string[] };
      const createdId = cmd?.createdIds?.[0];

      refreshItemList();
      addLog(`📥 本地图片已创建(base64，长度 ${dataUrl.length})，3s 后换源为网络地址`);

      if (!createdId) {
        addLog('⚠️ 未取到新建元素 id，跳过自动换源');

        return;
      }
      // 选中新建元素便于观察；清掉旧定时器，重新排 3s
      setSelectedElementIds([createdId]);
      if (replaceTimerRef.current !== null) {
        window.clearTimeout(replaceTimerRef.current);
      }
      replaceTimerRef.current = window.setTimeout(() => {
        replaceTimerRef.current = null;
        void performReplaceImageResource(createdId, localReplaceImageUrl);
      }, 3000);
    } catch (e) {
      addLog(`❌ 本地图片创建失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  /**
   * @internal
   * 读取多张本地图片并计算初始位置，批量创建后选中全部新元素并适配视口。
   * @param files 上传面板选择的图片文件列表
   * @returns 完成文件读取、布局计算及创建命令派发的 Promise
   */
  const handleCreateUploadedImageWithInitPosition = async (files: File[]) => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    try {
      const uploaded = await Promise.all(files.map(async file => {
        const dataUrl = await fileToDataURL(file);

        return { file, dataUrl, size: await getImageSize(dataUrl), id: generateGUID() };
      }));
      // free 布局默认使用 12000 像素的换行阈值，Demo 画布通常远小于此值，
      // 因此多图会一直向右排。按当前画布宽度设置阈值，让批量创建在可视范围内自动换行。
      const viewportWidth = artis.interaction.viewportParam.width || artis.container.offsetWidth || 750;
      const positions = artis.operations.getInitPosition(uploaded.map(({ id, size }) => ({
        id,
        nodeSize: size,
      })), { layout: 'free' });
      const positionById = new Map(positions.map(result => [result.id, result.position]));
      const schemas: ItemSchema[] = uploaded.map(({ file, dataUrl, size, id }) => {
        const position = positionById.get(id);

        if (!position) {
          throw new Error(`getInitPosition 未返回元素 ${id} 的有效位置`);
        }

        return {
          id,
          type: ArtisItemType.SPRITE,
          name: `上传图片_${file.name}`,
          property: {
            width: size.width,
            height: size.height,
            position,
            loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.image },
            image: dataUrl,
          },
        };
      });

      artis.command.execute('item.create', { schemas });
      const ids = uploaded.map(({ id }) => id);

      artis.operations.viewportFit({
        type: 'items',
        target: ids,
      });
      setSelectedElementIds(ids);
      refreshItemList();
      addLog(`✅ ${files.length} 张上传图片已批量创建（base64，getInitPosition 已按画布宽度 ${Math.round(viewportWidth)} 自动换行）`);
    } catch (e) {
      addLog(`❌ 上传图片创建失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  /**
   * @internal
   * 在编辑器画布的拖放位置批量创建图片，读取失败的文件记录日志并跳过。
   * 大图等比缩小至视口宽高的 60% 以内，多图按 24 个视图像素错位摆放。
   * 创建命令合并为一个批次并选中最后一张；异步读取期间实例变化则放弃创建。
   * @param event 画布容器接收到的文件拖放事件
   * @returns 完成文件读取与创建命令派发的 Promise，不等待各元素资源加载结束
   */
  const handleCanvasDrop = async (event: DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('Files')) {
      return;
    }
    event.preventDefault();
    const files = Array.from(event.dataTransfer.files).filter(file =>
      file.type.startsWith('image/') || !file.type || file.type === 'application/octet-stream');
    const artis = artisRef.current;

    if (!(artis instanceof Artis) || !files.length) {
      return;
    }
    const { left, top } = event.currentTarget.getBoundingClientRect();
    const point = artis.operations.getPixelPositionByViewPosition(new Vector2(event.clientX - left, event.clientY - top));
    const results = await Promise.allSettled(files.map(async file => {
      const image = await fileToDataURL(file);
      const size = await getImageSize(image);

      return {
        id: generateGUID(),
        type: ArtisItemType.SPRITE,
        name: `上传图片_${file.name}`,
        property: { ...size, image, loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.image } },
      } satisfies SpriteItemSchema;
    }));

    if (artisRef.current !== artis) {
      return;
    }
    const images = results.flatMap((result, index) => {
      if (result.status === 'fulfilled') {
        return [result.value];
      }
      addLog(`无法读取图片 ${files[index].name}`);

      return [];
    });

    if (!images.length) {
      return;
    }
    const maxSize = artis.interaction.getPixelSizeByViewSize(artis.view.size).multiply(DROP_IMAGE_MAX_VIEWPORT_RATIO);
    const offset = 24 / artis.view.zoom;

    artis.command.beginBatch();
    try {
      images.forEach((image, index) => {
        const { width, height } = image.property;
        const scale = Math.min(1, maxSize.x / width, maxSize.y / height);
        const position: [number, number] = [point.x + index * offset, point.y + index * offset];

        artis.command.execute('item.createPlaced', {
          schema: { ...image, property: { ...image.property, width: width * scale, height: height * scale, position } },
          placement: { mode: 'preserve' },
          select: index === images.length - 1,
        });
      });
      addLog(`已拖入 ${images.length} 张图片`);
    } catch (e) {
      addLog(`拖入图片失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      artis.command.endBatch();
      refreshItemList();
    }
  };

  /**
   * @internal
   * 为本地视频创建 Blob URL 并派发元素创建命令，成功取得 ID 后选中新元素。
   * @param file 待导入的本地视频文件
   * @returns 完成创建命令派发的 Promise，不等待视频资源加载结束
   */
  const handleCreateFromLocalVideo = async (file: File) => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    try {
      const blobUrl = fileToBlobURL(file);
      const schema: ItemSchema = {
        type: ArtisItemType.VIDEO,
        name: `本地视频_${Date.now()}`,
        property: {
          position: [540, 960],
          loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.video },
          video: blobUrl, // blob URL：Texture.fromVideo 透明支持
        },
      };
      const cmd = artis.command.execute('item.create', { schemas: schema }) as unknown as { createdIds?: string[] };
      const createdId = cmd?.createdIds?.[0];

      refreshItemList();
      addLog('📥 本地视频已创建(blob URL)，如需换源用下方 fixtures 切换');
      if (createdId) {
        setSelectedElementIds([createdId]);
      }
    } catch (e) {
      addLog(`❌ 本地视频创建失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // ==================== 空 url 占位 video 创建 + 5s 后换在线地址 ====================
  // 流程：
  //   1. item.create(video, property.video = '')——空 url 短路为占位元素，框架置 _pendingResource + 挂 loading
  //      （不 fetch），画布上元素立即显示 loading shimmer + “视频加载中”；
  //   2. 创建完成 5s 后，用在线视频地址走 `item.replaceSource`：框架命中 _pendingResource，复用已挂 loading
  //      走资源加载闭环，就绪/失败都关 loading + 清标记、写 property.video，失败经 getLoadError 观测。
  /**
   * @internal
   * 创建空地址的视频占位元素，5 秒后用在线视频素材发起静默换源。
   * 用于观察占位 loading 和资源补全流程；无素材或未取得元素 ID 时跳过换源。
   */
  const handleCreateEmptyVideoThenReplace = () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const onlineVideoUrl = VIDEO_FIXTURES.find(f => f.url)?.url ?? '';

    if (!onlineVideoUrl) {
      addLog('⚠️ 未找到可用在线视频地址（VIDEO_FIXTURES 为空），跳过');

      return;
    }
    const schema: ItemSchema = {
      type: ArtisItemType.VIDEO,
      name: `空url视频_${Date.now()}`,
      property: {
        position: [540, 960],
        loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.video },
        video: '', // 空 url：占位元素，框架挂 loading（不 fetch）
      },
    };
    const cmd = artis.command.execute('item.create', { schemas: schema }) as unknown as { createdIds?: string[] };
    const createdId = cmd?.createdIds?.[0];

    refreshItemList();
    addLog('📥 空 url 视频已创建（占位 · 应显示「视频加载中」），5s 后换源为在线地址');
    if (!createdId) {
      addLog('⚠️ 未取到新建元素 id，跳过自动换源');

      return;
    }
    setSelectedElementIds([createdId]);
    if (replaceTimerRef.current !== null) {
      window.clearTimeout(replaceTimerRef.current);
    }
    replaceTimerRef.current = window.setTimeout(() => {
      replaceTimerRef.current = null;
      const artisNow = artisRef.current;

      if (!artisNow) {
        return;
      }
      addLog('🔁 空 url 视频换源中（命中 pending，走 loading 闭环）…');
      try {
        artisNow.command.execute('item.replaceSource', { itemId: createdId, newUrl: onlineVideoUrl });
        addLog('✅ 空 url 视频换源已发起（loading 闭环，可 undo/redo；失败可由 getLoadError 观测）');
        refreshItemList();
      } catch (e) {
        addLog(`❌ 空 url 视频换源失败：${e instanceof Error ? e.message : String(e)}`);
      }
    }, 5000);
  };

  // ==================== 空 url 占位 effects 创建 + 5s 后换在线资源 ====================
  // 与「空 url 视频→5s 换源」同范式（统一 sprite/video/effects 传空 → 占位 + loading → replace 闭环）：
  //   1. item.create(effects, property.effects = '')——空 URL 创建占位元素，建占位 ArtisItem + 占位 VFXItem，
  //      框架置 _pendingResource + 挂 loading（不 fetch），画布上元素立即显示 loading shimmer + “动效加载中”；
  //   2. 创建完成 5s 后，用在线动效地址走 `item.replaceSource`：命中 _pendingResource，复用已挂 loading
  //      走资源加载闭环（换源内 dispose 旧子合成 + loadEffectsAsset 建新子合成），就绪/失败都在 finally
  //      关 loading + 清标记、写 property.effects，失败经 getLoadError 观测。
  /**
   * @internal
   * 创建空地址的动效占位元素，5 秒后用在线动效素材发起静默换源。
   * 用于观察异步动效加载和占位状态收尾；复用页面唯一的延迟换源定时器。
   */
  const handleCreateEmptyEffectsThenReplace = () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const onlineEffectsUrl = EFFECT_FIXTURES.find(f => f.url)?.url ?? '';

    if (!onlineEffectsUrl) {
      addLog('⚠️ 未找到可用在线动效地址（EFFECT_FIXTURES 为空），跳过');

      return;
    }
    const schema: ItemSchema = {
      type: ArtisItemType.EFFECTS,
      name: `空url动效_${Date.now()}`,
      property: {
        position: [540, 960],
        loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.effects },
        effects: '', // 空 url：占位元素，框架挂 loading（不 fetch）
      },
    };
    const cmd = artis.command.execute('item.create', { schemas: schema }) as unknown as { createdIds?: string[] };
    const createdId = cmd?.createdIds?.[0];

    refreshItemList();
    addLog('📥 空 url 动效已创建（占位 · 应显示「动效加载中」），5s 后换源为在线地址');
    if (!createdId) {
      addLog('⚠️ 未取到新建元素 id，跳过自动换源');

      return;
    }
    setSelectedElementIds([createdId]);
    if (replaceTimerRef.current !== null) {
      window.clearTimeout(replaceTimerRef.current);
    }
    replaceTimerRef.current = window.setTimeout(() => {
      replaceTimerRef.current = null;
      const artisNow = artisRef.current;

      if (!artisNow) {
        return;
      }
      addLog('🔁 空 url 动效换源中（命中 pending，走 loading 闭环）…');
      try {
        artisNow.command.execute('item.replaceSource', { itemId: createdId, newUrl: onlineEffectsUrl });
        addLog('✅ 空 url 动效换源已发起（loading 闭环，可 undo/redo；失败可由 getLoadError 观测）');
        refreshItemList();
      } catch (e) {
        addLog(`❌ 空 url 动效换源失败：${e instanceof Error ? e.message : String(e)}`);
      }
    }, 5000);
  };

  // ==================== 空 url 占位 sprite 创建 + 5s 后换在线资源 ====================
  // 与「空 url 视频→5s 换源」同范式（统一 sprite/video/effects 传空 → 占位 + loading → replace 闭环）：
  //   1. item.create(sprite, property.image = '')——空 url 建占位元素，框架置 _pendingResource + 挂 loading
  //      （不 fetch），画布上元素立即显示 loading shimmer + “图片加载中”；
  //   2. 创建完成 5s 后，用在线图片地址走 `item.replaceSource`：命中 _pendingResource，复用已挂 loading
  //      走资源加载闭环（静默换源内 try updateSpriteImage 成功后写 property + auto 收敛），就绪/失败都在
  //      finally 关 loading + 清标记，失败经 getLoadError 观测。
  /**
   * @internal
   * 创建空地址的图片占位元素，5 秒后用在线图片素材发起静默换源。
   * 用于观察图片占位 loading 和资源补全流程；无素材时记录日志并退出。
   */
  const handleCreateEmptySpriteThenReplace = () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const onlineImageUrl = IMAGE_FIXTURES.find(f => f.url)?.url ?? '';

    if (!onlineImageUrl) {
      addLog('⚠️ 未找到可用在线图片地址（IMAGE_FIXTURES 为空），跳过');

      return;
    }
    const schema: ItemSchema = {
      type: ArtisItemType.SPRITE,
      name: `空url图片_${Date.now()}`,
      property: {
        position: [540, 960],
        loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.image },
        image: '', // 空 url：占位元素，框架挂 loading（不 fetch）
      },
    };
    const cmd = artis.command.execute('item.create', { schemas: schema }) as unknown as { createdIds?: string[] };
    const createdId = cmd?.createdIds?.[0];

    refreshItemList();
    addLog('📥 空 url 图片已创建（占位 · 应显示「图片加载中」），5s 后换源为在线地址');
    if (!createdId) {
      addLog('⚠️ 未取到新建元素 id，跳过自动换源');

      return;
    }
    setSelectedElementIds([createdId]);
    if (replaceTimerRef.current !== null) {
      window.clearTimeout(replaceTimerRef.current);
    }
    replaceTimerRef.current = window.setTimeout(() => {
      replaceTimerRef.current = null;
      const artisNow = artisRef.current;

      if (!artisNow) {
        return;
      }
      addLog('🔁 空 url 图片换源中（命中 pending，走 loading 闭环）…');
      try {
        artisNow.command.execute('item.replaceSource', { itemId: createdId, newUrl: onlineImageUrl });
        addLog('✅ 空 url 图片换源已发起（loading 闭环，可 undo/redo；失败可由 getLoadError 观测）');
        refreshItemList();
      } catch (e) {
        addLog(`❌ 空 url 图片换源失败：${e instanceof Error ? e.message : String(e)}`);
      }
    }, 5000);
  };

  /**
   * @internal
   * 在编辑器模式创建错误资源并重复加载，最后使用有效素材检查错误状态恢复。
   * @param type 待验证的资源元素类型
   */
  const handleTestResourceErrorRecovery = (type: 'image' | 'video' | 'effects') => {
    const artis = artisRef.current;

    if (!(artis instanceof Artis)) {
      addLog('⚠️ 资源错误恢复案例仅支持 Artis 编辑器模式');

      return;
    }
    const invalidUrl = `https://invalid.invalid/artis-resource-error-${Date.now()}.${type === 'effects' ? 'json' : type === 'video' ? 'mp4' : 'png'}`;
    const validUrl = type === 'image'
      ? firstFixture(IMAGE_FIXTURES)
      : type === 'video'
        ? firstFixture(VIDEO_FIXTURES)
        : firstFixture(EFFECT_FIXTURES);

    if (!validUrl) {
      addLog(`⚠️ 未找到可用${type}素材，跳过资源错误恢复案例`);

      return;
    }
    const schema: ItemSchema = type === 'image'
      ? {
        type: ArtisItemType.SPRITE,
        name: `错误图片恢复_${Date.now()}`,
        property: { position: [540, 960], width: 300, height: 300, image: invalidUrl, loadingTips: { type: 'text', text: '图片加载中' }, errorText: '图片资源创建失败，请重试' },
      }
      : type === 'video'
        ? {
          type: ArtisItemType.VIDEO,
          name: `错误视频恢复_${Date.now()}`,
          property: { position: [540, 960], width: 400, height: 300, video: invalidUrl, loadingTips: { type: 'text', text: '视频加载中' }, errorText: '视频资源创建失败，请重试' },
        }
        : {
          type: ArtisItemType.EFFECTS,
          name: `错误动效恢复_${Date.now()}`,
          property: { position: [540, 960], width: 300, height: 300, effects: invalidUrl, loadingTips: { type: 'text', text: '动效加载中' }, errorText: '动效资源创建失败，请重试' },
        };
    const command = artis.command.execute('item.create', { schemas: schema }) as unknown as {
    createdIds?: string[];
    completion?: Promise<void>;
  };
    const createdId = command.createdIds?.[0];

    if (!createdId) {
      addLog('⚠️ 资源错误恢复案例未获得元素 ID');

      return;
    }
    setSelectedElementIds([createdId]);
    refreshItemList();
    addLog(`🧪 ${type} 错误资源创建已发起：${invalidUrl}`);

    /**
     * @internal
     * 等待首次失败后重试错误地址，再加载有效素材并记录恢复状态。
     * 每次异步加载结束后检查实例身份，避免继续操作已被替换的演示页实例。
     * @returns 完成重试及恢复检查的 Promise
     */
    const runRecovery = async (): Promise<void> => {
      try {
        await command.completion;
      } catch {
      // 创建资源失败属于本案例预期结果，继续执行重复加载与恢复步骤。
      }
      if (artisRef.current !== artis) {
        return;
      }
      addLog(`🔁 ${type} 第一次失败：errorState=${artis.operations.getItemErrorState(createdId)}，开始重复加载错误地址`);
      const retryCommand = artis.command.execute('item.replaceSource', { itemId: createdId, newUrl: invalidUrl });

      await retryCommand.completion.catch(/** 重复错误加载仍失败是预期结果。 */ () => undefined);
      if (artisRef.current !== artis) {
        return;
      }
      addLog(`🔁 ${type} 重复加载完成：errorState=${artis.operations.getItemErrorState(createdId)}，开始加载有效地址`);
      const recoveryCommand = artis.command.execute('item.replaceSource', { itemId: createdId, newUrl: validUrl });

      await recoveryCommand.completion.catch(/** 有效资源失败时保留日志，方便 demo 页定位素材问题。 */ () => undefined);
      if (artisRef.current === artis) {
        addLog(`✅ ${type} 恢复加载完成：errorState=${artis.operations.getItemErrorState(createdId)}，errorText=${artis.operations.getItemErrorText(createdId)}`);
        refreshItemList();
      }
    };

    void runRecovery();
  };

  /**
   * @internal
   * 读取单个选中图片元素的预览资源地址并写入日志；非编辑器模式或非单选时提示退出。
   */
  const handleInspectSelectedPreviewResource = () => {
    const artis = artisRef.current;
    const id = selectedIds.length === 1 ? selectedIds[0] : undefined;

    if (!(artis instanceof Artis) || !id) {
      addLog('⚠️ 请先选中一个图片元素，再读取预览地址');

      return;
    }
    const previewUrl = artis.element.getPreviewResource(id);

    addLog(`🔎 图片预览地址：${previewUrl ?? '资源尚未加载或不是图片'}`);
  };

  // ==================== 空 url 占位视频 → 5s 后「设置在线资源」对照 ====================
  // 与上方 handleCreateEmptyVideoThenReplace（走 item.replaceSource · 静默/不入史）对照：本案例用
  // `video.setSource` command（带 loading · 入 History，对称 sprite.setSource）给空占位视频补真资源，
  // 验证 pending 占位元素经「带 loading 入史」换源路径也能正确退出 loading + 清 _pendingResource（C7 一致）。
  /**
   * @internal
   * 创建空地址的视频占位元素，5 秒后通过可撤销的 video.setSource 命令设置在线资源。
   * 用于对照静默换源案例，观察写入历史的资源补全过程。
   */
  const handleCreateEmptyVideoThenSetSource = () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const onlineVideoUrl = VIDEO_FIXTURES.find(f => f.url)?.url ?? '';

    if (!onlineVideoUrl) {
      addLog('⚠️ 未找到可用在线视频地址（VIDEO_FIXTURES 为空），跳过');

      return;
    }
    const schema: ItemSchema = {
      type: ArtisItemType.VIDEO,
      name: `空url视频(setSource)_${Date.now()}`,
      property: {
        position: [540, 960],
        loadingTips: { type: 'text', text: LOADING_TEXT_BY_ELEMENT_TYPE.video },
        video: '', // 空 url：占位元素，框架挂 loading（不 fetch）
      },
    };
    const cmd = artis.command.execute('item.create', { schemas: schema }) as unknown as { createdIds?: string[] };
    const createdId = cmd?.createdIds?.[0];

    refreshItemList();
    addLog('📥 空 url 视频已创建（占位 · 应显示「视频加载中」），5s 后用 video.setSource 设为在线资源（入史·带 loading）');
    if (!createdId) {
      addLog('⚠️ 未取到新建元素 id，跳过自动设源');

      return;
    }
    setSelectedElementIds([createdId]);
    if (replaceTimerRef.current !== null) {
      window.clearTimeout(replaceTimerRef.current);
    }
    replaceTimerRef.current = window.setTimeout(() => {
      replaceTimerRef.current = null;
      const artisNow = artisRef.current;

      if (!artisNow) {
        return;
      }
      addLog('🔁 video.setSource 设源中（带 loading·入史）…');
      try {
      // video.setSource：带 withLoading · 入 History（与 item.replaceSource 静默不入史对照）
        artisNow.command.execute('video.setSource', { itemId: createdId, newVideoUrl: onlineVideoUrl });
        addLog('✅ video.setSource 已发起（入史，可 undo/redo；资源完成或失败后退出 loading）');
        refreshItemList();
      } catch (e) {
        addLog(`❌ video.setSource 设源失败：${e instanceof Error ? e.message : String(e)}`);
      }
    }, 5000);
  };

  /**
   * @internal
   * 通过 item.replaceSource 为指定图片元素发起静默换源，供本地资源回流为在线地址使用。
   * 命令不写入历史；旧纹理由资源服务在换源成功后按引用情况释放。
   * @param elementId 待替换资源的图片元素业务 ID
   * @param newUrl 新的在线资源地址；空地址时记录日志并退出
   * @returns 完成换源命令派发的 Promise，不表示异步资源已经就绪
   */
  const performReplaceImageResource = async (elementId: string, newUrl: string) => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    if (!newUrl) {
      addLog('⚠️ 未指定换源网络地址，跳过');

      return;
    }
    addLog('🔁 静默换源中（不进 loading）…');
    try {
      artis.command.execute('item.replaceSource', { itemId: elementId, newUrl });
      addLog('✅ 静默换源已发起（不入 History、不可 undo/redo；失败可由 getLoadError 观测）');
      refreshItemList();
    } catch (e) {
      addLog(`❌ 换源失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return { handleCreateFromLocalImage, handleCreateUploadedImageWithInitPosition, handleCanvasDrop, handleCreateFromLocalVideo,
    handleCreateEmptyVideoThenReplace, handleCreateEmptyEffectsThenReplace, handleCreateEmptySpriteThenReplace,
    handleTestResourceErrorRecovery, handleInspectSelectedPreviewResource, handleCreateEmptyVideoThenSetSource,
    performReplaceImageResource };
}
