import type { AnyArtisErrorInfo } from '@galacean/artis';

export type DiagnosticsModuleProps = {
  active: boolean;
  monitorEnabled: boolean;
  errors: readonly AnyArtisErrorInfo[];
  onTriggerContextLost: () => void;
  onManualRecreate: () => void | Promise<void>;
  onToggleMonitor: () => void;
  onClearErrors: () => void;
  onTriggerCommandError: () => void;
  onTriggerMethodError: () => void;
  onTriggerSnapshot: () => void | Promise<void>;
  onCollectStatsReport: () => void | Promise<void>;
  onDispose: () => void;
}

/**
 * 诊断面板模块：上下文恢复与手动重建、ErrorMonitor 开关、错误触发、快照预览、报文采集与错误列表展示。
 * @param props 面板激活与监控状态、错误记录、以及各动作回调（见 {@link DiagnosticsModuleProps}）
 */
export function DiagnosticsModule ({
  active,
  monitorEnabled,
  errors,
  onTriggerContextLost,
  onManualRecreate,
  onToggleMonitor,
  onClearErrors,
  onTriggerCommandError,
  onTriggerMethodError,
  onTriggerSnapshot,
  onCollectStatsReport,
  onDispose,
}: DiagnosticsModuleProps) {
  if (!active) {
    return null;
  }

  return (
    <>
      <div style={{ borderTop: '2px solid #ef5b6b', paddingTop: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#dc2626', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>💥 上下文恢复与手动重建</span>
          <span style={{ fontSize: 10, color: '#9ca3af', fontWeight: 400 }}>
            已启用上下文自动恢复
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            onClick={onTriggerContextLost}
            style={{ padding: '6px 8px', fontSize: 11, border: '1px solid #dc2626', borderRadius: 4, cursor: 'pointer', background: '#fef2f2', color: '#dc2626', fontWeight: 600 }}
          >
            💥 触发 context-lost
          </button>
          <button
            onClick={() => { void onManualRecreate(); }}
            style={{ padding: '6px 8px', fontSize: 11, border: '1px solid #f59e0b', borderRadius: 4, cursor: 'pointer', background: '#fffbeb', color: '#d97706', fontWeight: 600 }}
          >
            🔁 手动 recreate
          </button>
        </div>
        <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 4, lineHeight: 1.5 }}>
          触发后 Artis 自动恢复画布，保留当前实例、历史记录和选中状态。
          自恢复失败兜底走「手动 recreate」（彻底重建、真新实例，会丢历史栈/monitor，bindArtis 重接）。
        </div>
      </div>

      <div style={{ borderTop: '2px solid #f97316', paddingTop: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#ea580c', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>🛡️ ErrorMonitor</span>
          <span style={{
            fontSize: 10,
            padding: '1px 6px',
            borderRadius: 8,
            background: monitorEnabled ? '#dcfce7' : '#f3f4f6',
            color: monitorEnabled ? '#16a34a' : '#9ca3af',
            fontWeight: 600,
          }}>
            {monitorEnabled ? 'ON' : 'OFF'}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          <button
            onClick={onToggleMonitor}
            style={{
              flex: 1,
              padding: '6px 8px',
              fontSize: 12,
              border: `1px solid ${monitorEnabled ? '#16a34a' : '#f97316'}`,
              borderRadius: 4,
              cursor: 'pointer',
              background: monitorEnabled ? '#f0fdf4' : '#fff7ed',
              color: monitorEnabled ? '#16a34a' : '#ea580c',
              fontWeight: 600,
            }}
          >
            {monitorEnabled ? '✅ 已开启' : '开启 Monitor'}
          </button>
          <button
            onClick={onClearErrors}
            style={{ padding: '6px 10px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer', background: '#fff' }}
          >
            清空
          </button>
        </div>

        <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 4 }}>错误触发（需先开启 Monitor）</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          <button
            onClick={onTriggerCommandError}
            style={{ padding: '6px 8px', fontSize: 11, border: '1px solid #ef4444', borderRadius: 4, cursor: 'pointer', background: '#fef2f2', color: '#dc2626' }}
          >
            💥 Command 报错
          </button>
          <button
            onClick={onTriggerMethodError}
            style={{ padding: '6px 8px', fontSize: 11, border: '1px solid #f59e0b', borderRadius: 4, cursor: 'pointer', background: '#fffbeb', color: '#d97706' }}
          >
            💥 Method 报错
          </button>
          <button
            onClick={() => { void onTriggerSnapshot(); }}
            style={{ padding: '6px 8px', fontSize: 11, border: '1px solid #6366f1', borderRadius: 4, cursor: 'pointer', background: '#eef2ff', color: '#4f46e5' }}
          >
            📸 快照预览
          </button>
        </div>

        <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 4 }}>报文采集（无需开启 Monitor）</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          <button
            onClick={() => { void onCollectStatsReport(); }}
            style={{ padding: '6px 8px', fontSize: 11, border: '1px solid #0891b2', borderRadius: 4, cursor: 'pointer', background: '#ecfeff', color: '#0e7490', fontWeight: 600 }}
          >
            📦 收集报错报文
          </button>
        </div>

        {errors.length > 0 && (
          <div style={{ background: '#0f172a', borderRadius: 6, padding: 8, maxHeight: 480, overflow: 'auto' }}>
            <div style={{ fontSize: 10, color: '#64748b', marginBottom: 4, fontFamily: 'monospace' }}>最近 {errors.length} 条错误（最新在前）</div>
            {errors.map((info, index) => (
              <div key={index} style={{ marginBottom: 10, borderBottom: '1px solid #1e293b', paddingBottom: 8 }}>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontSize: 10, padding: '1px 5px', borderRadius: 4, background: '#7c3aed', color: '#fff', fontFamily: 'monospace', flexShrink: 0 }}>
                    {info.phase}
                  </span>
                  {info.gizmoType && (
                    <span style={{ fontSize: 10, padding: '1px 5px', borderRadius: 4, background: '#0369a1', color: '#fff', fontFamily: 'monospace' }}>
                      gizmo:{info.gizmoType}
                    </span>
                  )}
                  {info.commandId && (
                    <span style={{ fontSize: 10, padding: '1px 5px', borderRadius: 4, background: '#065f46', color: '#fff', fontFamily: 'monospace' }}>
                      cmd:{info.commandId}
                    </span>
                  )}
                  {info.methodName && (
                    <span style={{ fontSize: 10, padding: '1px 5px', borderRadius: 4, background: '#92400e', color: '#fff', fontFamily: 'monospace' }}>
                      fn:{info.methodName}
                    </span>
                  )}
                  <span style={{ fontSize: 9, color: '#64748b', fontFamily: 'monospace', marginLeft: 'auto' }}>
                    {new Date(info.timestamp).toLocaleTimeString()}
                  </span>
                </div>

                <div style={{ fontSize: 11, color: '#f87171', fontFamily: 'monospace', marginBottom: 6, wordBreak: 'break-all' }}>
                  ❌ {info.error.message}
                </div>

                <div style={{ marginBottom: 6 }}>
                  <div style={{ fontSize: 10, color: '#fbbf24', fontFamily: 'monospace', marginBottom: 2 }}>
                    📋 Recent Commands ({info.recentCommands.length})
                  </div>
                  {info.recentCommands.length === 0
                    ? <div style={{ fontSize: 10, color: '#475569', fontFamily: 'monospace', paddingLeft: 8 }}>— 无历史命令 —</div>
                    : info.recentCommands.map((command, commandIndex) => (
                      <div key={commandIndex} style={{ fontSize: 10, color: '#94a3b8', fontFamily: 'monospace', paddingLeft: 8, lineHeight: 1.7 }}>
                        <span style={{ color: '#64748b' }}>[{commandIndex}]</span>{' '}
                        <span style={{ color: '#e2e8f0' }}>{command.commandId}</span>
                      </div>
                    ))
                  }
                </div>

                <div>
                  <div style={{ fontSize: 10, color: '#38bdf8', fontFamily: 'monospace', marginBottom: 2 }}>
                    📸 Scene Snapshot
                  </div>
                  <div style={{ fontSize: 10, color: '#94a3b8', fontFamily: 'monospace', paddingLeft: 8, lineHeight: 1.8 }}>
                    <span style={{ color: '#64748b' }}>size: </span>
                    <span style={{ color: '#e2e8f0' }}>{info.snapshot.sceneSize.width} × {info.snapshot.sceneSize.height}</span>
                    {'  '}
                    <span style={{ color: '#64748b' }}>zoom: </span>
                    <span style={{ color: '#e2e8f0' }}>{info.snapshot.viewport.zoom.toFixed(3)}</span>
                    {'  '}
                    <span style={{ color: '#64748b' }}>translate: </span>
                    <span style={{ color: '#e2e8f0' }}>[{info.snapshot.viewport.translation[0].toFixed(1)}, {info.snapshot.viewport.translation[1].toFixed(1)}]</span>
                  </div>
                  <div style={{ fontSize: 10, color: '#94a3b8', fontFamily: 'monospace', paddingLeft: 8, lineHeight: 1.8 }}>
                    <span style={{ color: '#64748b' }}>selected: </span>
                    <span style={{ color: '#4ade80' }}>[{info.snapshot.selectedItems.join(', ') || '—'}]</span>
                    {'  '}
                    <span style={{ color: '#64748b' }}>loading: </span>
                  </div>
                  <SnapshotItems info={info} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <button
        onClick={onDispose}
        style={{ padding: '8px 12px', background: '#ef4444', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' }}
      >
        Dispose
      </button>
    </>
  );
}

function SnapshotItems ({ info }: { info: AnyArtisErrorInfo }) {
  const items = info.artisVariant === 'Artis' ? info.snapshot.items : [];

  return (
    <>
      <div style={{ fontSize: 10, color: '#64748b', fontFamily: 'monospace', paddingLeft: 8, marginTop: 2 }}>
        items ({items.length}):
      </div>
      {items.length === 0
        ? <div style={{ fontSize: 10, color: '#475569', fontFamily: 'monospace', paddingLeft: 16 }}>— 无元素 —</div>
        : items.map((rawItem, index) => {
          const item = rawItem as { type: string; id: string; position: [number, number]; visible: boolean; isLocked: boolean; parentId?: string };

          return (
            <div key={index} style={{ fontSize: 10, fontFamily: 'monospace', paddingLeft: 16, lineHeight: 1.7 }}>
              <span style={{ color: '#64748b' }}>[{index}]</span>{' '}
              <span style={{ color: '#818cf8' }}>{item.type}</span>{' '}
              <span style={{ color: '#94a3b8' }}>{item.id.slice(0, 8)}..</span>{' '}
              <span style={{ color: '#64748b' }}>pos:</span>
              <span style={{ color: '#e2e8f0' }}>
                [{(item.position?.[0] ?? 0).toFixed(0)},{(item.position?.[1] ?? 0).toFixed(0)}]
              </span>{' '}
              {!item.visible && <span style={{ color: '#f87171' }}>hidden</span>}
              {item.isLocked && <span style={{ color: '#fbbf24' }}>🔒</span>}
              {item.parentId && <span style={{ color: '#64748b' }}>↳{item.parentId.slice(0, 6)}..</span>}
            </div>
          );
        })
      }
    </>
  );
}
