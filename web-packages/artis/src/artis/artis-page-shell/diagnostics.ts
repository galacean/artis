import type { AnyArtisErrorInfo } from '@galacean/artis';
import { getContainerSize } from '@galacean/artis';
import { useEffect } from 'react';
import type { ArtisPageShellState } from './state';

/** 组装诊断面板的全部动作回调：ErrorMonitor 开关、错误触发、快照预览与报文采集。 */
export function createDiagnosticsActions (state: ArtisPageShellState) {
  const { artisRef, addLog, errorMonitorEnabled, setErrorMonitorEnabled, setErrorLogs } = state;

  // ==================== ErrorMonitor ====================

  /** 开启 / 关闭 ErrorMonitor */
  const handleToggleErrorMonitor = () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    if (!errorMonitorEnabled) {
      artis.enableErrorMonitor((info: AnyArtisErrorInfo) => {
        addLog(`🚨 Error [${info.phase}] ${info.error.message.slice(0, 60)}`);
        setErrorLogs(prev => [info, ...prev].slice(0, 10));
      });
      setErrorMonitorEnabled(true);
      addLog('🟢 ErrorMonitor 已开启');
    } else {
    // 重置：dispose 当前实例（监控器会一同清理），重建时不再开启
      addLog('⚠️ 关闭 ErrorMonitor 需重建实例，请手动切换 Mode 重置');
    }
  };

  /** 触发 Command 报错：执行一个未注册的 Command */
  const handleTriggerCommandError = () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    try {
      artis.command.execute('__non_existent_command__', {});
    } catch (e) {
      addLog(`✅ Command 错误已触发: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  /** 触发门面层方法报错：调用不存在的方法（通过 monkey-patch 制造错误） */
  const handleTriggerMethodError = () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    const originalSetBackground = artis.setBackground.bind(artis);

    // 临时替换为抛错版本，触发 wrapMethod 的 catch
    artis.setBackground = () => {
      throw new Error('mock method error: invalid background config');
    };
    try {
      artis.setBackground({ type: 'color', color: 'invalid' });
    } catch (e) {
      addLog(`✅ Method 错误已触发: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
    // 恢复原始方法
      ; artis.setBackground = originalSetBackground;
    }
  };

  /** 生成一份 ArtisErrorInfo mock（recentCommands 取诊断轨迹 + 当前场景快照），console.log 并复制到剪贴板供复现页粘贴 */
  const handleTriggerSnapshotPreview = async () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    try {
      // 读取现有现场数据，不执行真实 Command，避免预览污染场景、History 或选区。
      const report = await artis.collectStatsReport();
      const recentCommands = [...report.commands]
        .reverse()
        .slice(0, 20)
        .map((entry, traceIndex) => ({
          commandId: entry.commandId,
          traceIndex,
          params: entry.params ?? {},
          args: entry.args,
          // StatsReport 已经输出统一的脱敏投影；此处保持不可精确重放。
          replayable: false,
        }));
      const info = {
        phase: 'command-execute',
        error: { name: 'MockError', message: '快照预览 mock（非真实报错）', stack: '' },
        artisVariant: 'Artis',
        recentCommands,
        timestamp: Date.now(),
        snapshot: {
          sceneSize: { width: report.canvas.cssWidth, height: report.canvas.cssHeight },
          viewport: {
            zoom: artis.view.zoom,
            translation: [artis.view.translation.x, artis.view.translation.y],
            // 与真实 ErrorMonitor.getViewport 同口径：size 取容器尺寸，不是画布内容尺寸。
            size: getContainerSize(artis.container),
            contentRatio: artis.view.contentRatio,
          },
          items: report.elements.items,
          selectedItems: report.elements.selectedIds,
        },
      };
      const json = JSON.stringify(info, null, 2);

      console.log('[快照预览] ArtisErrorInfo mock:', info);
      const logHead = `📸 ArtisErrorInfo mock 已 console.log · recentCommands=${recentCommands.length} · items=${info.snapshot.items.length}`;

      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(json)
          .then(() => addLog(`${logHead} · 已复制到剪贴板 (${json.length} 字符)`))
          .catch(() => addLog(`${logHead} · 剪贴板写入失败，请从 console 复制`));
      } else {
        addLog(`${logHead} · 无剪贴板 API，请从 console 复制`);
      }
    } catch (error) {
      addLog(`❌ 快照预览失败: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  /** 直接收集一份当前场景的错误现场报文（manual reason），console.log 并复制到剪贴板 */
  const handleCollectStatsReport = async () => {
    const artis = artisRef.current;

    if (!artis) {
      return;
    }
    try {
      const report = await artis.collectStatsReport();
      const json = JSON.stringify(report, null, 2);

      console.log('[报错报文] StatsReport:', report);
      const logHead = `📦 报文已收集 · id=${report.meta.reportId.slice(0, 8)}.. · fps=${report.fps?.value ?? '—'} · items=${report.elements.items.length} · commands=${report.commands.length}`;

      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(json)
          .then(() => addLog(`${logHead} · 已复制到剪贴板 (${json.length} 字符)`))
          .catch(() => addLog(`${logHead} · 剪贴板写入失败，请从 console 复制`));
      } else {
        addLog(`${logHead} · 无剪贴板 API，请从 console 复制`);
      }
    } catch (e) {
      addLog(`❌ 报文收集失败: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  /** 清空 ErrorLog 面板 */
  const handleClearErrorLogs = () => {
    setErrorLogs([]);
    addLog('🧹 ErrorLog 已清空');
  };

  /** 点击历史栈某行：undo/redo 回跳到该索引（目标行成为新 HEAD） */
  const handleJumpHistory = (targetIndex: number) => {
    const instance = artisRef.current;

    if (!instance) {
      return;
    }
    const history = instance.history;

    if (targetIndex === history.getCurrentIndex()) {
      return;
    }
    while (history.getCurrentIndex() > targetIndex && history.canUndo()) {
      if (!history.undo()) { break; }
    }
    while (history.getCurrentIndex() < targetIndex && history.canRedo()) {
      if (!history.redo()) { break; }
    }
    addLog(`⏮️ 历史回跳 → #${history.getCurrentIndex()}`);
  };

  return { handleToggleErrorMonitor, handleTriggerCommandError, handleTriggerMethodError, handleTriggerSnapshotPreview, handleCollectStatsReport, handleClearErrorLogs, handleJumpHistory };
}

export function useArtisPageShellKeyboard (state: ArtisPageShellState, deps: { handleDeleteSelected: () => void; handlePlay: () => void; handlePause: () => void }) {
  const { isScene, isPlaying } = state;
  const { handleDeleteSelected, handlePlay, handlePause } = deps;

  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) {
        return false;
      }

      const tagName = target.tagName.toLowerCase();

      return target.isContentEditable || tagName === 'input' || tagName === 'textarea' || tagName === 'select';
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || isEditableTarget(event.target)) {
        return;
      }

      // Backspace：删除选中元素（两种模式均生效）。preventDefault 防浏览器后退导航。
      if (event.key === 'Backspace') {
        event.preventDefault();
        handleDeleteSelected();

        return;
      }

      // SceneArtis 的空格播放快捷键在元素列表按钮获得焦点时停用。
      if (event.key === ' ' || event.code === 'Space') {
        if (!isScene || (event.target instanceof HTMLButtonElement && event.target.closest('.artis-page-layer-sidebar'))) {
          return;
        }
        event.preventDefault();
        if (isPlaying) {
          handlePause();
        } else {
          handlePlay();
        }

        return;
      }

    // 撤销/重做快捷键（Cmd/Ctrl+Z、Cmd/Ctrl+Shift+Z）由 Artis KeyBindingController 统一处理。
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  });

}
