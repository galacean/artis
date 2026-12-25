// 各页面在构造 Artis 时传 perf: true（采得到 INIT 段），再调本函数设日志回调。
import type { PerfReport, PerfMetric } from '@galacean/artis';

/** 可启用性能监测的最小结构（Artis / SceneArtis 或提供相同方法的编辑器 均满足） */
type PerfMonitorable = {
  enablePerfMonitor: (callback: (report: PerfReport) => void) => void;
}

/** 阶段标签：phase → 中文名（未知阶段兜底原值） */
const PHASE_LABEL: Record<string, string> = {
  'init': '初始化(构造)',
  'resource-load': '资源加载',
  'scene-build': '场景构建(A)',
  'scene-assemble': '场景装配(C)',
  'scene-render': 'Player加载+首帧(B/D)',
  'gizmo-prepare': 'Gizmo装配',
  'ready': '总耗时(ready)',
  'method': '方法耗时',
};

function formatMetric (m: PerfMetric): string {
  const label = PHASE_LABEL[m.phase] ?? m.phase;
  const ctx = m.context ? ' ' + JSON.stringify(m.context) : '';

  return `  ${label.padEnd(20)} ${m.duration.toFixed(1).padStart(8)} ms${ctx}`;
}

/**
 * 为页面的 Artis 实例开启性能监测日志。
 *
 * 调用前提：构造时已传 { perf: true }，否则 INIT 段测不到。
 * ready 时整体上报一次，控制台输出各阶段耗时 + READY 总时长。
 *
 * @param artis Artis / SceneArtis 或提供相同方法的编辑器 实例
 */
export function enableArtisPerfLog (artis: PerfMonitorable): void {
  artis.enablePerfMonitor(report => {
    console.groupCollapsed(
      `%c[Perf] Artis 性能上报 · 总耗时 ${report.totalDuration?.toFixed(1) ?? '-'} ms · ${report.metrics.length} 项`,
      'color:#23c4a8;font-weight:700',
    );
    for (const m of report.metrics) {
      console.log(formatMetric(m));
    }
    console.groupEnd();
  });
}
