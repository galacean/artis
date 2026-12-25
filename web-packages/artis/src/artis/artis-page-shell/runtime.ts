import { useEffect, useRef } from 'react';
import type { BaseArtis } from '@galacean/artis';
import { SceneArtis, Artis, ArtisItemType, OfficialStateId, RichTextEditMode, gizmoConfig, resizeSelectionConfig } from '@galacean/artis';
import { enableArtisPerfLog } from '../utils/perf-monitor';
import { enableArtisStabilityLog } from '../utils/stability-monitor';
import { PRODUCT_GIZMO_PREFERENCES, buildFontFamilyCallbackUrl, registerEditorDemoCardTypes } from './helpers';
import type { ArtisInstance } from './helpers';
import type { ArtisDataFile } from './artis-data';
import type { ArtisPageShellState, GizmoNode } from './state';
import type { GizmoRounds } from '../artis-page-controls/types';
import { FONT_FAMILY_CALLBACK_SCENARIO } from '../artis-page-modules';
import type { FontFamilyCallbackPayload } from '../artis-page-modules';
import { bindFrameAnimationPlayback } from './frame-animation-playback';

declare global {
  /**
   * @internal
   * 演示页注入的控制台调试入口，不作为 SDK 的公共窗口契约。
   */
  interface Window {
    /** 挂载当前 Artis 实例，方便控制台调试 */
    artis?: unknown;
  }
}

/**
 * @internal
 * 管理演示页实例的创建、销毁和重建，并同步日志、历史栈及 Gizmo 调试状态。
 * 模式切换时重建实例，组件卸载时清理实例、定时器和页面事件监听。
 * @param state 页面状态、实例引用及各面板的刷新入口
 * @param artisMode 当前运行模式，决定创建 Artis 编辑器还是 SceneArtis 场景实例
 * @returns 初始化、销毁、模拟上下文丢失和重建实例的操作
 */
export function useArtisPageShellRuntime (state: ArtisPageShellState, artisMode: 'editor' | 'scene') {
  const {
    isScene, containerRef, artisRef, setCurrentState, setActiveFeatureModule, setArtisInstance, setSceneStatus,
    replaceTimerRef, setActiveGizmos, setGizmoRounds, getGizmoDisplayId, setContextMenu, addLog, designSystemLanguageRef,
    fontFamilyCallbackScenarioItemIdRef, setFontFamilyCallbackScenario, refreshItemListRef, refreshSelectedInfoRef,
    refreshSceneListRef, getSelectedElementIdsRef, setCommandStack, setIsPlaying, setLastLoadedKey, setSceneList, artisDataFile, artisDataLoadIdRef,
  } = state;
  const pendingSnapshot = useRef<Artis | null>(null);

  /**
   * @internal
   * 绑定当前实例及其历史栈、日志和自动恢复回调。
   * @param instance 初次创建或手动重建后需要绑定的实例
   * @param cardsRegistered 快照加载前已注册演示卡片
   */
  const bindArtis = (instance: ArtisInstance, cardsRegistered = false): void => {
    artisRef.current = instance;
    setArtisInstance(instance);
    window.artis = instance;
    if (instance instanceof Artis && !cardsRegistered) {
      registerEditorDemoCardTypes(instance, () => designSystemLanguageRef.current);
    }

    /**
     * @internal
     * 为新实例接入性能、稳定性和业务事件日志，并同步选区、场景与交互状态。
     * 每个实例仅绑定一次，监听随实例销毁释放。
     */
    const attachLogs = (): void => {
      const baseInstance = instance as BaseArtis;

      if (instance instanceof Artis) {
        instance.on('image-cut.change', ({ box }) => {
          const { x, y } = box.getSize();

          addLog(`✂️ 裁剪尺寸 ${x.toFixed(1)} × ${y.toFixed(1)}`);
        });
      }
      bindFrameAnimationPlayback(baseInstance);
      enableArtisPerfLog(instance);
      enableArtisStabilityLog(instance);
      baseInstance.on('artis.init', () => addLog('✅ init'));
      baseInstance.on('artis.ready', () => {
        addLog('✅ ready');
        refreshItemListRef.current();
      });
      baseInstance.on('item.create', () => refreshItemListRef.current());
      baseInstance.on('item.geometryCreate', () => refreshItemListRef.current());
      baseInstance.on('item.errorCreate', /** 记录资源创建失败事件，供 demo 面板观察错误态和资源地址。 */ info => {
        addLog(`⚠️ 创建资源失败：${info.type} / ${info.source}${info.resourceUrl ? ` / ${info.resourceUrl}` : ''}（${info.errorText}）`);
        refreshItemListRef.current();
      });
      // Effects 子预合成在 item.create 之后异步挂载；loading 收尾时重新采集 Player 树。
      baseInstance.on('loading.change', () => refreshItemListRef.current());
      baseInstance.on('scene.loaded', () => addLog('✅ sceneLoaded'));
      baseInstance.on('scene.datachange', () => refreshItemListRef.current());
      baseInstance.on('view.transform', state =>
        addLog(`📐 viewport: zoom=${state.zoom.toFixed(3)}, t=[${state.translation[0].toFixed(1)}, ${state.translation[1].toFixed(1)}]`));
      baseInstance.on('text.input', info => {
        if (info.itemId !== fontFamilyCallbackScenarioItemIdRef.current) {
          return;
        }
        const callbackPayload: FontFamilyCallbackPayload = {
          itemId: info.itemId,
          fontFamily: info.fontFamily,
          fontUrl: buildFontFamilyCallbackUrl(info.fontFamily, info.text),
        };
        const failures = [
          info.fontFamily === FONT_FAMILY_CALLBACK_SCENARIO.expectedFontFamily
            ? undefined
            : `text.input fontFamily 应为 ${FONT_FAMILY_CALLBACK_SCENARIO.expectedFontFamily}，实际为 ${info.fontFamily}`,
          info.text === FONT_FAMILY_CALLBACK_SCENARIO.inputText
            ? undefined
            : `text.input text 应为 ${FONT_FAMILY_CALLBACK_SCENARIO.inputText}，实际为 ${info.text}`,
        ].filter((failure): failure is string => Boolean(failure));
        const passed = failures.length === 0;

        setFontFamilyCallbackScenario({
          status: passed ? 'passed' : 'failed',
          itemId: info.itemId,
          inputText: info.text,
          callbackPayload,
          error: passed ? undefined : failures.join('；'),
        });
        addLog(`${passed ? '✅' : '❌'} text.input 字体回调${passed ? '符合预期' : `不符合预期: ${failures.join('；')}`}`);
      });
      baseInstance.on('selection.change', ids => {
        addLog(`🎯 选中: [${ids.join(', ')}]`);
        refreshSelectedInfoRef.current();
      });
      baseInstance.on('item.dragstart', type => addLog(`✋ dragStart: ${type}`));
      baseInstance.on('item.dragend', type => addLog(`🏁 dragEnd: ${type}`));
      const stateOff = instance.states.on('stateChange', ({ currentState }) => {
        setCurrentState(currentState.id);
        if (currentState.id === OfficialStateId.SHAPE || currentState.id === OfficialStateId.PEN) {
          setActiveFeatureModule('properties');
        }
      });
      let richTextArea: HTMLTextAreaElement | undefined;
      const syncTextProperties = () => refreshSelectedInfoRef.current();
      const bindRichTextArea = (area?: HTMLTextAreaElement): void => {
        richTextArea?.removeEventListener('select', syncTextProperties);
        richTextArea?.removeEventListener('selectionchange', syncTextProperties);
        richTextArea = area;
        area?.addEventListener('select', syncTextProperties);
        area?.addEventListener('selectionchange', syncTextProperties);
      };
      const stopRichTextMode = instance.editor2D.on('editmodechange', mode => {
        const wasEditing = Boolean(richTextArea);

        bindRichTextArea(mode instanceof RichTextEditMode ? mode.session.textAreaElement : undefined);
        if (richTextArea) {
          setActiveFeatureModule('properties');
        }
        if (richTextArea || wasEditing) {
          syncTextProperties();
        }
      });

      baseInstance.on('item.propertychange', ({ id }) => {
        if (getSelectedElementIdsRef.current()[0] === id && instance.item.getArtisItem(id)?.type === ArtisItemType.RICH_TEXT) {
          syncTextProperties();
        }
      });
      baseInstance.on('artis.dispose', () => {
        bindRichTextArea();
        stopRichTextMode();
      });

      baseInstance.on('artis.dispose', stateOff);
      baseInstance.on('renderer.contextlost', () => addLog('💥 contextLost：等待 engine 自恢复'));
      baseInstance.on('renderer.contextrestored', () => addLog('✅ contextRestored：engine 已自恢复 GPU 资源'));
      baseInstance.on('recovery.failed', info => addLog(`🛑 rebuildFailed：${info.reason}`));
      baseInstance.on('artis.dispose', () => addLog('🗑️ dispose'));
      setCurrentState(instance.states.activeState.id);

      // SceneArtis 专属：场景库增删 / 激活场景变化 → 刷新场景列表 UI
      if (instance instanceof SceneArtis) {
        instance.store.on('scenesUpdate', () => refreshSceneListRef.current());
        instance.store.on('activeSceneChange', () => {
          refreshSceneListRef.current();
          refreshItemListRef.current();
          const next = instance.activeSceneId;

          if (next) {
            addLog(`🔁 场景切换完成 → ${next}`);
          }
        });
      }
    };

    /**
     * @internal
     * 将实例历史栈映射为面板条目，同时同步当前历史位置与会话状态。
     */
    const refreshCommandStack = (): void => {
      setCommandStack({
        entries: instance.history.getHistory().map((command, index) => ({
          commandId: command.commandId,
          index,
        })).reverse(),
        currentIndex: instance.history.getCurrentIndex(),
        inSession: instance.history.inSession,
      });
    };

    // HistoryManager.dispose 随实例销毁清空监听。
    instance.history.addOnChange(refreshCommandStack);
    refreshCommandStack();
    attachLogs();
    // 上下文恢复保留当前实例与事件绑定，回调只刷新界面。
    instance.enableContextRecovery({
      onRecovered: () => {
        refreshItemListRef.current();
        addLog('🔄 context-lost 自恢复完成（同实例·engine 自重建 GPU 资源）');
      },
    });
  };

  const cancelPendingSnapshot = () => {
    const pending = pendingSnapshot.current;

    pendingSnapshot.current = null;
    if (pending) {
      pending.dispose();
      pending.container.remove();
    }
  };

  const disposeArtis = () => {
    cancelPendingSnapshot();
    const instance = artisRef.current;

    if (!instance) { return; }
    if (window.artis === instance) {
      delete window.artis;
    }
    instance.dispose();
    if (instance.container.classList.contains('artis-page-snapshot-host')) {
      instance.container.remove();
    }
    artisRef.current = null;
    setArtisInstance(null);
    refreshSelectedInfoRef.current();
    setCommandStack({ entries: [], currentIndex: -1, inSession: false });
  };

  // Artis.run 只能调用一次。在等大的隐藏容器里加载快照，成功后才替换原画布。
  const initializeArtis = async (file?: ArtisDataFile) => {
    const container = containerRef.current;

    if (!container || (file && isScene)) { return; }
    const loadId = artisDataLoadIdRef.current;
    const host = file ? document.createElement('div') : container;

    if (file) {
      cancelPendingSnapshot();
      host.className = 'artis-page-snapshot-host';
      host.style.visibility = 'hidden';
      container.append(host);
    } else {
      disposeArtis();
      setIsPlaying(false);
    }
    let instance: ArtisInstance | undefined;

    try {
      instance = isScene
        ? new SceneArtis(container, {
          background: { type: 'color', color: '#f0f0f0' },
          defaultState: 'move',
          perf: true,
          gizmoConfigs: PRODUCT_GIZMO_PREFERENCES,
        })
        : new Artis(host, {
          background: { type: 'dot-board' },
          defaultState: 'move',
          perf: true,
          // 静态图片与 GIF 的选区图标统一由 SelectionImageIcon 绘制。
          gizmoConfigs: [...PRODUCT_GIZMO_PREFERENCES, gizmoConfig(resizeSelectionConfig, { imageLogoUrl: '' })],
        });
      if (file && instance instanceof Artis) {
        pendingSnapshot.current = instance;
        registerEditorDemoCardTypes(instance, () => designSystemLanguageRef.current);
      } else {
        bindArtis(instance);
      }
      if (instance instanceof SceneArtis) {
        setSceneList([]);
        setLastLoadedKey(undefined);
        setSceneStatus('已初始化（待加载 JSON）');

        return;
      }
      await instance.run(file?.data);
      if (file && pendingSnapshot.current === instance && loadId === artisDataLoadIdRef.current) {
        const ids = instance.store.items.map(item => item.id);

        if (ids.length > 0) {
          instance.operations.viewportFit({ type: 'items', target: ids });
        }
        pendingSnapshot.current = null;
        disposeArtis();
        host.style.visibility = '';
        setIsPlaying(false);
        bindArtis(instance, true);
        refreshItemListRef.current();
        addLog(`✅ 场景初始化完成：${file.name}（${ids.length} 个元素）`);
      }
    } catch (error) {
      if (file) {
        if (loadId !== artisDataLoadIdRef.current || (instance && pendingSnapshot.current !== instance)) { return; }
      } else {
        if (instance && artisRef.current !== instance) { return; }
        disposeArtis();
      }
      addLog(`❌ 场景初始化失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      if (file && !instance) { host.remove(); }
      if (pendingSnapshot.current === instance) { cancelPendingSnapshot(); }
    }
  };

  useEffect(() => {
    void initializeArtis();

    return () => {
      disposeArtis();
      if (replaceTimerRef.current !== null) {
        window.clearTimeout(replaceTimerRef.current);
        replaceTimerRef.current = null;
      }
    };
  // refresh* 函数每次渲染重建，仅用于副作用内读取最新选中/列表，不应触发实例重建；
  // isScene 由 artisMode 派生。故仅以 artisMode 为重建触发源。
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artisMode]);

  // Gizmo onMouse hook 真源（不进 React state，由 rAF 拉取同步，避免每轮事件触发重渲染）。
  // hook 全部 active gizmo（顶层 + ClickDragMultiplex 内层子候选）的 onMouseDown/Move/Up，读取事件 Accepted 标志：
  // - down/up：每次接受事件时在该实例上累加计数（__phaseCounts），tick 发布为按 type 的色板索引；
  //   方块按计数取色常驻，下次接受事件再换色——累计式反馈不在帧间回退。
  // - move：同 down/up 累计式——每次 onMouseMove 接受事件时计数 +1（拖拽期间每帧 move 事件使色板前移，
  //   表现「正在处理 move」的活跃反馈；指针停止则色板冻结在最近一色），在下一次移动时更新。
  // 不改 Editor2D 源码：仅在页面实例上 monkey-patch gizmo 实例方法。

// 对全部 active gizmo 安装 onMouse hook（保存原方法、换上包装器）。切 state/装配变化后对新图重装。
// 顶层 gizmo + ClickDragMultiplexGizmo 内层候选（click/dragCandidates）一并 hook：内层候选虽不进
// Manager 实例表、不经 GH 顶层 fan-out，但 multiplex 在内部把事件路由给 winner 候选时会调其 onMouse，
// 故 hook 内层候选即可捕获子 gizmo 的相位 true。
/**
 * @internal
 * Gizmo 调试包装器读取的最小鼠标事件契约，用于判断相位是否被有效处理。
 * isAccepted 表示事件是否被接受；isCanceled 标识取消流程，取消事件不计入调试相位。
 */
type HookMouseInputEvent = { isAccepted: () => boolean; isCanceled: () => boolean }
/**
 * @internal
 * 可安装鼠标相位观测包装器的 Gizmo 结构，包含原方法和单轮调试状态。
 */
type HookableGizmo = {
  /** 用于识别 Gizmo 类别和复合分发器的类型名。 */
  type: string;
  /** 按下阶段处理器，包装后仍以当前 Gizmo 为 this 调用原方法。 */
  onMouseDown: (e: HookMouseInputEvent) => void;
  /** 移动阶段处理器。 */
  onMouseMove: (e: HookMouseInputEvent) => void;
  /** 拖拽阶段处理器。 */
  onMouseDrag: (e: HookMouseInputEvent) => void;
  /** 松开阶段处理器。 */
  onMouseUp: (e: HookMouseInputEvent) => void;
  /** 首次安装时保存的原始处理器，同时作为避免重复包装的标记。 */
  __origOnMouse?: {
    /** 原始按下阶段处理器。 */
    down: (e: HookMouseInputEvent) => void;
    /** 原始移动阶段处理器。 */
    move: (e: HookMouseInputEvent) => void;
    /** 原始拖拽阶段处理器。 */
    drag: (e: HookMouseInputEvent) => void;
    /** 原始松开阶段处理器。 */
    up: (e: HookMouseInputEvent) => void;
  };
  /** 当前事件轮次的颜色索引及各阶段是否有效接受事件。 */
  __round?: { colorIdx: number; down: boolean; move: boolean; drag: boolean; up: boolean };
  /** 复合分发器中的点击候选，用于展开内部 Gizmo。 */
  clickCandidates?: () => readonly HookableGizmo[];
  /** 复合分发器中的拖拽候选。 */
  dragCandidates?: () => readonly HookableGizmo[];
  /** multiplex 的辅助 drag 候选（Phase B 优先试，框选 selector 走这里）。 */
  auxiliaryBehavior?: () => HookableGizmo | undefined;
}
/**
 * @internal
 * 为活动 Gizmo 及复合分发器候选安装鼠标相位包装器，跳过已安装的实例。
 * 保留原处理器调用，仅记录被接受且未取消的事件，用于演示页调试展示。
 * @param inst 当前页面实例；未初始化时不执行任何操作
 */
const installGizmoHooks = (inst: ArtisInstance | null) => {
  const tops = (inst?.gizmoManager?.activeGizmos ?? []) as unknown as HookableGizmo[];
  // 展开：顶层 + multiplex 内层候选（去重）。轮态挂在实例上，由 tick 经 flat 读出按 type 发布。
  const seen = new Set<HookableGizmo>();
  const all: HookableGizmo[] = [];

  for (const g of tops) {
    if (!seen.has(g)) {
      seen.add(g); all.push(g);
    }
    if (g.type === 'click-drag-multiplex' && typeof g.clickCandidates === 'function') {
      const aux = typeof g.auxiliaryBehavior === 'function' ? g.auxiliaryBehavior() : undefined;

      for (const c of [...g.clickCandidates(), ...g.dragCandidates!(), ...(aux ? [aux] : [])]) {
        if (c && !seen.has(c)) {
          seen.add(c); all.push(c);
        }
      }
    }
  }
  for (const gizmo of all) {
    if (!gizmo.__origOnMouse) {
      gizmo.__origOnMouse = {
        down: gizmo.onMouseDown,
        move: gizmo.onMouseMove,
        drag: gizmo.onMouseDrag,
        up: gizmo.onMouseUp,
      };
      // 「一轮事件同色，下轮换色」：Down 接受事件时 colorIdx+1（开新轮、选新色）并置 down；
      // 本轮 move/drag/up 接受事件时仅置 flag（不换色）。D/M/Dg/U 四块在本轮用同一 colorIdx 取色，
      // 仅对应 flag 置位时点亮。一轮 = Down→…→Up，下次 Down 换色。
      // canceled 事件不计相位：multiplex 在 drag winner 出线时会给 click 侧补发一个 canceled mouseUp
      // 收尾（_finishClickSideForDrag），ChangeSelection.onMouseUp 仍会 accept()——那不是真实 release，
      // 故每个相位都加 !isCanceled() 守卫，避免 change-selection 的 U 在 move 拖拽起手时误亮。
      // 每次新 Down 一律先把四块清成灰（move/drag/up=false），再在 accept 时置 down——无论本 gizmo
      // 是否赢得了本次 Down，都不残留上一轮的 Dg/U。
      gizmo.onMouseDown = (e => {
        gizmo.__origOnMouse!.down.call(gizmo, e);
        const prevColorIdx = gizmo.__round?.colorIdx ?? -1;
        const accept = e.isAccepted() && !e.isCanceled();

        gizmo.__round = {
          colorIdx: accept ? prevColorIdx + 1 : prevColorIdx,
          down: accept,
          move: false,
          drag: false,
          up: false,
        };
      });
      gizmo.onMouseMove = (e => {
        gizmo.__origOnMouse!.move.call(gizmo, e);
        if (e.isAccepted() && !e.isCanceled() && gizmo.__round) {
          gizmo.__round.move = true;
        }
      });
      gizmo.onMouseDrag = (e => {
        gizmo.__origOnMouse!.drag.call(gizmo, e);
        if (e.isAccepted() && !e.isCanceled() && gizmo.__round) {
          gizmo.__round.drag = true;
        }
      });
      gizmo.onMouseUp = (e => {
        gizmo.__origOnMouse!.up.call(gizmo, e);
        if (e.isAccepted() && !e.isCanceled() && gizmo.__round) {
          gizmo.__round.up = true;
        }
      });
    }
  }
};

// GizmoManager.activeGizmos 列表 + 各 gizmo 四相位累计色板索引实时同步（rAF 拉模型）。
// 每帧在 tick 内调 installGizmoHooks（幂等、已 hook 的实例跳过），可覆盖切 state 装配变化与
// 手动 recreate 整实例替换（artisRef.current 换新、新 manager/新 gizmo）两条路径，无需 added/removing 订阅。
// 相位计数挂在实例上，签名变化才 setState（避免每帧重渲染）。
useEffect(() => {
  let raf = 0;
  let lastSig = '';
  /**
   * @internal
   * 逐帧采集活动 Gizmo 树和事件轮次，仅在快照变化时更新 React 状态。
   * 每轮采集后安排下一帧，外层 effect 清理时取消尚未执行的回调。
   */
  const tick = () => {
    installGizmoHooks(artisRef.current);
    const tops = artisRef.current?.gizmoManager?.activeGizmos ?? [];
    // 构建树 + 收集所有实例（含 multiplex 内层候选与 auxiliary）以读 __round（本轮色板索引 + 四相位 flag）。
    const flat: { id: string; round?: { colorIdx: number; down: boolean; move: boolean; drag: boolean; up: boolean } }[] = [];
    const nodes: GizmoNode[] = tops.map(g => {
      const inst = g as { type: string; __round?: { colorIdx: number; down: boolean; move: boolean; drag: boolean; up: boolean }; clickCandidates?: () => readonly HookableGizmo[]; dragCandidates?: () => readonly HookableGizmo[]; auxiliaryBehavior?: () => HookableGizmo | undefined };
      const id = getGizmoDisplayId(g);

      if (inst.__round) {
        flat.push({ id, round: inst.__round });
      }
      if (g.type === 'click-drag-multiplex' && typeof inst.clickCandidates === 'function') {
        const click = inst.clickCandidates();
        const drag = inst.dragCandidates!();
        const aux = typeof inst.auxiliaryBehavior === 'function' ? inst.auxiliaryBehavior() : undefined;

        for (const c of [...click, ...drag, ...(aux ? [aux] : [])]) {
          if (c.__round) {
            flat.push({ id: getGizmoDisplayId(c), round: c.__round });
          }
        }
        const children = [
          ...click.map(c => ({ id: getGizmoDisplayId(c), kind: 'click' as const, type: c.type })),
          ...drag.map(c => ({ id: getGizmoDisplayId(c), kind: 'drag' as const, type: c.type })),
          ...(aux ? [{ id: getGizmoDisplayId(aux), kind: 'aux' as const, type: aux.type }] : []),
        ];

        return children.length > 0 ? { id, type: g.type, children } : { id, type: g.type };
      }

      return { id, type: g.type };
    });
    // rounds: 实例 id → 本轮色板索引 + 四相位 flag。D/M/Dg/U 四块用同一 colorIdx 取色，仅 flag 置位时点亮。
    const rounds: GizmoRounds = {};

    for (const f of flat) {
      if (!f.round) {
        continue;
      }
      rounds[f.id] = f.round;
    }
    const sig = JSON.stringify(nodes) + '||' + JSON.stringify(rounds);

    if (sig !== lastSig) {
      lastSig = sig;
      setActiveGizmos(nodes);
      setGizmoRounds(rounds);
    }
    raf = requestAnimationFrame(tick);
  };

  raf = requestAnimationFrame(tick);

  return () => cancelAnimationFrame(raf);
  // installGizmoHooks 仅闭包读 gizmoHook ref / artisRef，无过期风险；rAF 循环只挂载一次，故 deps 空。
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, []);

// 绑定右键菜单到容器（canvas 会拦截 React 合成事件，需要用原生事件）
// These refs are stable and intentionally keep this native event binding mounted once.
useEffect(() => {
  const container = containerRef.current;

  if (!container) {
    return;
  }
  /**
   * @internal
   * 阻止浏览器默认右键菜单，在存在选中元素时按鼠标在视口中的位置显示演示页菜单。
   * @param e 画布容器捕获的原生右键事件
   */
  const handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    if (artisRef.current) {
      const ids = getSelectedElementIdsRef.current();

      if (ids.length > 0) {
        setContextMenu({ x: e.clientX, y: e.clientY });
      }
    }
  };
  /**
   * @internal
   * 单击画布容器时关闭演示页右键菜单。
   */
  const handleClick = () => setContextMenu(null);

  container.addEventListener('contextmenu', handleContextMenu, true);
  container.addEventListener('click', handleClick);

  return () => {
    container.removeEventListener('contextmenu', handleContextMenu, true);
    container.removeEventListener('click', handleClick);
  };
// eslint-disable-next-line react-hooks/exhaustive-deps
}, []);

/**
 * @internal
 * 手动销毁当前实例并清空页面引用和命令栈展示。
 */
const handleDispose = () => {
  if (artisRef.current || pendingSnapshot.current) {
    disposeArtis();
    addLog('🗑️ 手动 dispose');
  }
};

/**
 * @internal
 * 通过 WEBGL_lose_context 扩展模拟上下文丢失，以观察实例的自动恢复流程。
 * 当前实例或扩展不可用时直接退出，缺少扩展会记录提示日志。
 */
const handleTriggerContextLost = () => {
  const artis = artisRef.current;

  if (!artis) {
    return;
  }
  const canvas = artis.container.querySelector('canvas');
  const gl = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl');
  const ext = gl?.getExtension('WEBGL_lose_context');

  if (!ext) {
    addLog('⚠️ 无法获取 WEBGL_lose_context 扩展');

    return;
  }
  addLog('💥 触发 context-lost，等待 Artis 自动恢复…');
  ext.loseContext();
};

/**
 * @internal
 * 手动重建当前实例，重新注册演示卡片并绑定日志、历史监听和页面引用。
 * @returns 完成实例替换的 Promise；重建失败时记录日志
 */
const handleManualRecreate = async () => {
  const artis = artisRef.current;

  if (!artis) {
    return;
  }
  cancelPendingSnapshot();
  addLog('🔁 手动 recreate 开始…');
  try {
    const next = await artis.recreate();

    if (artisRef.current !== artis) {
      next.dispose();

      return;
    }
    bindArtis(next);
    refreshItemListRef.current();
    addLog('✅ 手动 recreate 完成，引用已替换');
  } catch (e) {
    addLog(`❌ 手动 recreate 失败: ${e instanceof Error ? e.message : String(e)}`);
  }
};

return {
  handleDispose, handleTriggerContextLost, handleManualRecreate,
  handleInitArtis: () => { void initializeArtis(); },
  handleInitSceneFromArtisData: () => artisDataFile && initializeArtis(artisDataFile),
};
}
