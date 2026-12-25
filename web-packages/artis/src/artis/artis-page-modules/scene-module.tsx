
import { SceneVideoExportRange } from './types';

export type SceneViewEditorItem = {
  key: string;
  viewSize: [number, number];
  safeArea: [number, number, number, number];
  direction: 'x' | 'y';
  tick: number;
}

export type SceneSourceEditorItem = {
  id: string;
  url: string;
  views: SceneViewEditorItem[];
}

export type SceneListItem = {
  id: string;
  label: string;
  active: boolean;
  readonly?: boolean;
  hasSafeArea?: boolean;
}

export type SceneModuleProps = {
  active: boolean;
  status: string;
  isPlaying: boolean;
  time: number;
  referenceLineEnabled: boolean;
  safeAreaShown: boolean;
  sources: SceneSourceEditorItem[];
  sizeAdaptEnabled: boolean;
  scenes: SceneListItem[];
  onReferenceLineChange: (enabled: boolean) => void;
  onSafeAreaShownChange: (enabled: boolean) => void;
  onSizeAdaptChange: (enabled: boolean) => void;
  onSourceUrlChange: (id: string, url: string) => void;
  onSourceRemove: (id: string) => void;
  onSourceAdd: () => void;
  onViewChange: (sourceId: string, key: string, patch: Partial<SceneViewEditorItem>) => void;
  onViewRemove: (sourceId: string, key: string) => void;
  onViewAdd: (sourceId: string) => void;
  onInitialize: () => void;
  onLoadJson: () => void | Promise<void>;
  onPlay: () => void;
  onPause: () => void;
  onSceneSwitch: (sceneId: string) => void;
  exportingVideo: boolean;
  onExportVideo: (range: SceneVideoExportRange) => Promise<void>;
}

export function SceneModule ({
  active,
  status,
  isPlaying,
  time,
  referenceLineEnabled,
  safeAreaShown,
  sources,
  sizeAdaptEnabled,
  scenes,
  onReferenceLineChange,
  onSafeAreaShownChange,
  onSizeAdaptChange,
  onSourceUrlChange,
  onSourceRemove,
  onSourceAdd,
  onViewChange,
  onViewRemove,
  onViewAdd,
  onInitialize,
  onLoadJson,
  onPlay,
  onPause,
  onSceneSwitch,
  exportingVideo,
  onExportVideo,
}: SceneModuleProps) {
  if (!active) {
    return null;
  }
  const activeScene = scenes.find(scene => scene.active);
  const exportDisabled = exportingVideo || !activeScene;

  return (
    <div style={{ border: '1px solid #2563eb', borderRadius: 6, padding: 10, background: '#f0f7ff' }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: '#2563eb', marginBottom: 6 }}>SceneArtis 控制</div>

      <div style={{ fontSize: 11, color: '#374151', marginBottom: 8, padding: '4px 6px', background: '#fff', borderRadius: 4, border: '1px solid #e5e7eb' }}>
        <div>状态：{status}</div>
        <div>播放：{isPlaying ? '▶ 播放中' : '⏸ 已停止'}</div>
        <div>时间：{time}s</div>
      </div>

      <div style={{ display: 'flex', gap: 16, marginBottom: 8, padding: '4px 6px', background: '#fff', borderRadius: 4, border: '1px solid #e5e7eb', fontSize: 11, color: '#374151' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
          <input
            type='checkbox'
            checked={referenceLineEnabled}
            onChange={event => onReferenceLineChange(event.target.checked)}
          />
          参考线（吸附对齐）
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
          <input
            type='checkbox'
            checked={safeAreaShown}
            onChange={event => onSafeAreaShownChange(event.target.checked)}
          />
          出血区展示
        </label>
      </div>

      <div style={{ marginBottom: 8, padding: 6, background: '#fff', borderRadius: 4, border: '1px solid #dbeafe' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: '#1e40af' }}>入参 sources（{sources.length}）</span>
          <label style={{ fontSize: 11, color: '#374151', display: 'flex', alignItems: 'center', gap: 4 }}>
            <input
              type='checkbox'
              checked={sizeAdaptEnabled}
              onChange={event => onSizeAdaptChange(event.target.checked)}
            />
            尺寸自适应
          </label>
        </div>

        {sources.map((source, sourceIndex) => (
          <div key={source.id} style={{ marginBottom: 6, padding: 6, background: '#f8fafc', borderRadius: 4, border: '1px solid #e2e8f0' }}>
            <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 10, color: '#64748b', minWidth: 18 }}>#{sourceIndex + 1}</span>
              <input
                type='text'
                placeholder='产物 JSON URL'
                value={source.url}
                onChange={event => onSourceUrlChange(source.id, event.target.value)}
                style={{ flex: 1, fontSize: 11, padding: '3px 6px', border: '1px solid #cbd5e1', borderRadius: 3 }}
              />
              <button
                onClick={() => onSourceRemove(source.id)}
                disabled={sources.length <= 1}
                style={{ fontSize: 11, padding: '3px 6px', border: '1px solid #ef4444', borderRadius: 3, cursor: sources.length <= 1 ? 'not-allowed' : 'pointer', background: '#fff', color: '#ef4444', opacity: sources.length <= 1 ? 0.5 : 1 }}
              >
                ✕
              </button>
            </div>

            <div style={{ paddingLeft: 8 }}>
              <div style={{ fontSize: 10, color: '#64748b', marginBottom: 2 }}>
                views（{source.views.length}）{source.views.length === 0 && '：仅 origin 单场景'}
              </div>
              {source.views.map(view => (
                <div key={view.key} style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 3, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 9, color: '#94a3b8' }}>view</span>
                  <input
                    type='number'
                    title='宽'
                    value={view.viewSize[0]}
                    onChange={event => onViewChange(source.id, view.key, { viewSize: [Number(event.target.value) || 0, view.viewSize[1]] })}
                    style={{ width: 48, fontSize: 10, padding: '2px 4px', border: '1px solid #cbd5e1', borderRadius: 3 }}
                  />
                  <span style={{ fontSize: 10, color: '#94a3b8' }}>×</span>
                  <input
                    type='number'
                    title='高'
                    value={view.viewSize[1]}
                    onChange={event => onViewChange(source.id, view.key, { viewSize: [view.viewSize[0], Number(event.target.value) || 0] })}
                    style={{ width: 48, fontSize: 10, padding: '2px 4px', border: '1px solid #cbd5e1', borderRadius: 3 }}
                  />
                  <select
                    value={view.direction}
                    onChange={event => onViewChange(source.id, view.key, { direction: event.target.value as 'x' | 'y' })}
                    style={{ fontSize: 10, padding: '2px 4px', border: '1px solid #cbd5e1', borderRadius: 3 }}
                  >
                    <option value='y'>y</option>
                    <option value='x'>x</option>
                  </select>
                  <span style={{ fontSize: 9, color: '#94a3b8' }}>tick</span>
                  <input
                    type='number'
                    value={view.tick}
                    onChange={event => onViewChange(source.id, view.key, { tick: Number(event.target.value) || 0 })}
                    style={{ width: 40, fontSize: 10, padding: '2px 4px', border: '1px solid #cbd5e1', borderRadius: 3 }}
                  />
                  <input
                    type='text'
                    title='安全区 top,bottom,left,right'
                    value={view.safeArea.join(',')}
                    onChange={event => {
                      const values = event.target.value.split(',').map(value => Number(value) || 0);

                      onViewChange(source.id, view.key, { safeArea: [values[0] ?? 0, values[1] ?? 0, values[2] ?? 0, values[3] ?? 0] });
                    }}
                    placeholder='safety'
                    style={{ width: 70, fontSize: 10, padding: '2px 4px', border: '1px solid #cbd5e1', borderRadius: 3 }}
                  />
                  <button
                    onClick={() => onViewRemove(source.id, view.key)}
                    style={{ fontSize: 10, padding: '2px 5px', border: '1px solid #ef4444', borderRadius: 3, cursor: 'pointer', background: '#fff', color: '#ef4444' }}
                  >
                    ✕
                  </button>
                </div>
              ))}
              <button
                onClick={() => onViewAdd(source.id)}
                style={{ fontSize: 10, padding: '2px 8px', border: '1px solid #2563eb', borderRadius: 3, cursor: 'pointer', background: '#fff', color: '#2563eb' }}
              >
                + view
              </button>
            </div>
          </div>
        ))}

        <button
          onClick={onSourceAdd}
          style={{ width: '100%', fontSize: 11, padding: '4px', border: '1px dashed #2563eb', borderRadius: 4, cursor: 'pointer', background: '#fff', color: '#2563eb' }}
        >
          + source
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <button
          onClick={onInitialize}
          style={{ padding: '8px 6px', fontSize: 12, border: '1px solid #2563eb', borderRadius: 4, cursor: 'pointer', background: '#fff', color: '#2563eb', fontWeight: 600 }}
        >
          🔁 初始化 Artis
        </button>
        <button
          onClick={() => { void onLoadJson(); }}
          style={{ padding: '8px 6px', fontSize: 12, border: '1px solid #2563eb', borderRadius: 4, cursor: 'pointer', background: '#2563eb', color: '#fff', fontWeight: 600 }}
        >
          📄 加载 JSON
        </button>
        <button
          onClick={onPlay}
          disabled={isPlaying}
          style={{ padding: '8px 6px', fontSize: 12, border: '1px solid #16a34a', borderRadius: 4, cursor: isPlaying ? 'not-allowed' : 'pointer', background: isPlaying ? '#e5e7eb' : '#16a34a', color: '#fff', fontWeight: 600, opacity: isPlaying ? 0.6 : 1 }}
        >
          ▶ 播放
        </button>
        <button
          onClick={onPause}
          disabled={!isPlaying}
          style={{ padding: '8px 6px', fontSize: 12, border: '1px solid #d97706', borderRadius: 4, cursor: !isPlaying ? 'not-allowed' : 'pointer', background: !isPlaying ? '#e5e7eb' : '#d97706', color: '#fff', fontWeight: 600, opacity: !isPlaying ? 0.6 : 1 }}
        >
          ⏸ 暂停
        </button>
        <button
          type='button'
          onClick={() => { void onExportVideo(SceneVideoExportRange.Full); }}
          disabled={exportDisabled}
          style={{ gridColumn: '1 / -1', padding: '8px 6px', fontSize: 12, border: '1px solid #2563eb', borderRadius: 4, cursor: 'pointer', background: '#fff', color: '#2563eb', fontWeight: 600, opacity: exportDisabled ? 0.5 : 1 }}
        >
          {exportingVideo ? '正在导出视频…' : activeScene?.hasSafeArea ? '导出视频（包含安全区）' : '导出视频'}
        </button>
        {activeScene?.hasSafeArea && (
          <button
            type='button'
            onClick={() => { void onExportVideo(SceneVideoExportRange.SafeArea); }}
            disabled={exportDisabled}
            style={{ gridColumn: '1 / -1', padding: '8px 6px', fontSize: 12, border: '1px solid #2563eb', borderRadius: 4, cursor: 'pointer', background: '#fff', color: '#2563eb', fontWeight: 600, opacity: exportDisabled ? 0.5 : 1 }}
          >
            导出视频（安全区内）
          </button>
        )}
      </div>

      {scenes.length > 0 && (
        <div style={{ marginTop: 8, padding: 6, background: '#fff', borderRadius: 4, border: '1px solid #dbeafe' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: '#1e40af', marginBottom: 4 }}>
            场景列表（{scenes.length}）— 点击切换
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 180, overflow: 'auto' }}>
            {scenes.map(scene => (
              <button
                key={scene.id}
                onClick={() => onSceneSwitch(scene.id)}
                title={scene.id}
                style={{
                  textAlign: 'left',
                  fontSize: 11,
                  padding: '4px 6px',
                  border: `1px solid ${scene.active ? '#16a34a' : '#e2e8f0'}`,
                  borderRadius: 3,
                  cursor: 'pointer',
                  background: scene.active ? '#dcfce7' : '#fff',
                  color: scene.active ? '#15803d' : '#334155',
                  fontWeight: scene.active ? 600 : 400,
                }}
              >
                {scene.active ? '✅ ' : '○ '}{scene.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
