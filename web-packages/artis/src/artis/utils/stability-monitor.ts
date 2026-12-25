// 各页面在构造 Artis 后调用。健康度变化（context-lost / 出错率 / 同因聚集）实时输出。
import type { HealthState } from '@galacean/artis';

/** 可启用稳定性监测的最小结构（Artis / SceneArtis 或提供相同方法的编辑器 均满足） */
export type StabilityMonitorable = {
  enableStabilityMonitor: (callback: (state: HealthState) => void) => void;
  on: (event: 'renderer.contextlost' | 'renderer.contextrestored', cb: () => void) => unknown;
}

/** 按 score 着色：≥0.8 绿 / ≥0.5 橙 / <0.5 红 */
function scoreColor (score: number): string {
  if (score >= 0.8) {
    return '#23c4a8';
  }
  if (score >= 0.5) {
    return '#f0a93b';
  }

  return '#ef5b6b';
}

/**
 * 为页面的 Artis 实例开启稳定性监测日志。
 *
 * 健康度变化时折叠输出 score + signals + reasons；
 * 另监听 artis renderer context 事件打醒目日志（context-lost 为瞬态抖动，
 * effects Player 已 opt-in 自恢复，engine 在 webglcontextrestored 上就地重建 GPU 资源后上层自动轻同步）。
 *
 * @param artis Artis / SceneArtis 或提供相同方法的编辑器 实例
 */
export function enableArtisStabilityLog (artis: StabilityMonitorable): void {
  artis.enableStabilityMonitor(state => {
    const color = scoreColor(state.score);

    console.groupCollapsed(
      `%c[Stability] 健康 ${state.score.toFixed(2)} · ${state.signals.length ? state.signals.join(', ') : '健康'}`,
      `color:${color};font-weight:700`,
    );
    if (state.reasons.length) {
      console.log(state.reasons.map(r => `  • ${r}`).join('\n'));
    }
    console.groupEnd();
  });

  // context-lost 是 P0 瞬态：单独打一条醒目日志，便于一眼发现
  artis.on('renderer.contextlost', () => {
    console.warn('%c[Stability] WebGL context lost — 等待 engine 自恢复', 'color:#f0a93b;font-weight:700');
  });
  artis.on('renderer.contextrestored', () => {
    console.log('%c[Stability] WebGL context restored — engine 已自恢复 GPU 资源', 'color:#23c4a8;font-weight:700');
  });
}
