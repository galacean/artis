import { ItemCreateType } from '@galacean/artis';
import { ToolIcon } from '../artis-page-controls';
import type { EditableBox, MaskMode, SelectedItemInfo } from './types';

const MASK_MODE_LABELS: Record<MaskMode, string> = {
  paint: '涂抹',
  erase: '擦除',
  'box-paint': '框选涂抹',
  'box-erase': '框选擦除',
};

const CREATE_TYPES = [
  { type: ItemCreateType.TEXT, label: '文本' },
  { type: ItemCreateType.IMAGE_GENERATOR, label: '图片' },
  { type: ItemCreateType.VIDEO_GENERATOR, label: '视频' },
  { type: ItemCreateType.FRAME, label: '画板（拖拽）' },
] as const;

export type InteractionModuleProps = {
  active: boolean;
  currentState: string;
  selectedInfo: SelectedItemInfo | null;
  cutBox: EditableBox;
  expandBox: EditableBox;
  textEditContent: string;
  brushSize: number;
  maskMode: MaskMode;
  maskColor: string;
  maskBackgroundColor: string;
  createType: string;
  onCutBoxChange: (box: EditableBox) => void;
  onApplyCutBox: () => void;
  onExpandBoxChange: (box: EditableBox) => void;
  onApplyExpandBox: () => void;
  onTextEditContentChange: (value: string) => void;
  onInitSpriteTextEdit: () => void;
  onApplySpriteText: () => void;
  onBrushSizeChange: (value: number) => void;
  onMaskModeChange: (mode: MaskMode) => void;
  onApplyMask: () => void;
  onClearMask: () => void;
  onMaskColorChange: (value: string) => void;
  onMaskBackgroundColorChange: (value: string) => void;
  onApplyMaskColors: () => void;
  onSetMaskImage: (enabled: boolean) => void;
  onCreateTypeChange: (type: ItemCreateType, label: string) => void;
}

type BoxEditorProps = {
  value: EditableBox;
  onChange: (value: EditableBox) => void;
}

function BoxEditor ({ value, onChange }: BoxEditorProps) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 6 }}>
      {(['minX', 'minY', 'maxX', 'maxY'] as const).map(key => (
        <label key={key} style={{ fontSize: 11 }}>
          {key}:{' '}
          <input
            type='number'
            value={value[key]}
            onChange={event => onChange({ ...value, [key]: Number(event.target.value) })}
            style={{ width: 50, fontSize: 11, padding: '2px 4px' }}
          />
        </label>
      ))}
    </div>
  );
}

export function InteractionModule ({
  active,
  currentState,
  selectedInfo,
  cutBox,
  expandBox,
  textEditContent,
  brushSize,
  maskMode,
  maskColor,
  maskBackgroundColor,
  createType,
  onCutBoxChange,
  onApplyCutBox,
  onExpandBoxChange,
  onApplyExpandBox,
  onTextEditContentChange,
  onInitSpriteTextEdit,
  onApplySpriteText,
  onBrushSizeChange,
  onMaskModeChange,
  onApplyMask,
  onClearMask,
  onMaskColorChange,
  onMaskBackgroundColorChange,
  onApplyMaskColors,
  onSetMaskImage,
  onCreateTypeChange,
}: InteractionModuleProps) {
  if (!active) {
    return null;
  }

  return (
    <>
      <div style={{ fontSize: 12, color: '#6b7280' }}>
        State: <strong>{currentState}</strong>
      </div>

      {currentState === 'move' && selectedInfo && (
        <div style={{ padding: 8, background: '#f0f9ff', borderRadius: 6, fontSize: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>📦 选中元素信息</div>
          <div>名称: {selectedInfo.name}</div>
          <div>ID: {selectedInfo.id}</div>
          <div>宽: {selectedInfo.width.toFixed(1)} / 高: {selectedInfo.height.toFixed(1)}</div>
          <div>旋转: {selectedInfo.rotation.toFixed(1)}°</div>
        </div>
      )}

      {currentState === 'hand' && selectedInfo && (
        <div style={{ padding: 8, background: '#f0fdf4', borderRadius: 6, fontSize: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>👁️ 查看模式（只读）</div>
          <div>名称: {selectedInfo.name}</div>
          <div>宽: {selectedInfo.width.toFixed(1)} / 高: {selectedInfo.height.toFixed(1)}</div>
          <div>旋转: {selectedInfo.rotation.toFixed(1)}°</div>
          <div style={{ color: '#6b7280', marginTop: 4 }}>Transform 显示但不可交互</div>
        </div>
      )}

      {currentState === 'imageCut' && (
        <div style={{ padding: 8, background: '#fef3c7', borderRadius: 6, fontSize: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>✂️ 图片裁剪</div>
          {selectedInfo ? (
            <>
              <div>元素: {selectedInfo.name}</div>
              <div>包围盒: {selectedInfo.width.toFixed(0)} × {selectedInfo.height.toFixed(0)}</div>
              <BoxEditor value={cutBox} onChange={onCutBoxChange} />
              <button
                onClick={onApplyCutBox}
                style={{ marginTop: 6, padding: '4px 12px', fontSize: 11, background: '#f59e0b', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}
              >
                设置裁剪范围
              </button>
            </>
          ) : <div style={{ color: '#6b7280' }}>请选中图片元素</div>}
        </div>
      )}

      {currentState === 'imageExpand' && (
        <div style={{ padding: 8, background: '#ede9fe', borderRadius: 6, fontSize: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>🔲 图片扩展</div>
          {selectedInfo ? (
            <>
              <div>元素: {selectedInfo.name}</div>
              <div>包围盒: {selectedInfo.width.toFixed(0)} × {selectedInfo.height.toFixed(0)}</div>
              <BoxEditor value={expandBox} onChange={onExpandBoxChange} />
              <button
                onClick={onApplyExpandBox}
                style={{ marginTop: 6, padding: '4px 12px', fontSize: 11, background: '#7c3aed', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}
              >
                设置扩展范围
              </button>
            </>
          ) : <div style={{ color: '#6b7280' }}>请选中图片元素</div>}
        </div>
      )}

      {currentState === 'imageTextEdit' && (
        <div style={{ padding: 8, background: '#fce7f3', borderRadius: 6, fontSize: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>✏️ 精准改字（SpriteTextEdit）</div>
          {selectedInfo?.type === 'sprite' ? (
            <>
              <div>元素: {selectedInfo.name}</div>
              <div style={{ color: '#6b7280', marginTop: 2 }}>初始化 3 个改字片段：上(未改)、中(已改/绿)、下(编辑中)</div>
              <input
                value={textEditContent}
                onChange={event => onTextEditContentChange(event.target.value)}
                placeholder='编辑中片段的文本'
                style={{ width: '100%', marginTop: 4, padding: '4px 8px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 4 }}
              />
              <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                <button onClick={onInitSpriteTextEdit} style={{ padding: '4px 12px', fontSize: 11, background: '#ec4899', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>初始化改字示例</button>
                <button onClick={onApplySpriteText} style={{ padding: '4px 12px', fontSize: 11, background: '#db2777', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>生效编辑文本</button>
              </div>
            </>
          ) : <div style={{ color: '#6b7280' }}>请先选中一个图片(sprite)元素</div>}
        </div>
      )}

      {currentState === 'imageMask' && (
        <div style={{ padding: 8, background: '#f0fdfa', borderRadius: 6, fontSize: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, marginBottom: 4 }}>
            <ToolIcon kind='mask' />蒙版绘制
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <span>笔刷粗细:</span>
            <input type='range' min={1} max={50} value={brushSize} onChange={event => onBrushSizeChange(Number(event.target.value))} style={{ flex: 1 }} />
            <span>{brushSize}px</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
            <span>模式:</span>
            {(Object.keys(MASK_MODE_LABELS) as MaskMode[]).map(modeOption => (
              <button
                key={modeOption}
                onClick={() => onMaskModeChange(modeOption)}
                style={{
                  padding: '4px 12px',
                  fontSize: 11,
                  background: maskMode === modeOption ? '#14b8a6' : '#e5e7eb',
                  color: maskMode === modeOption ? '#fff' : '#374151',
                  border: 'none',
                  borderRadius: 4,
                  cursor: 'pointer',
                }}
              >
                {MASK_MODE_LABELS[modeOption]}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <button onClick={onApplyMask} style={{ padding: '4px 12px', fontSize: 11, background: '#14b8a6', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>生效蒙版</button>
            <button onClick={onClearMask} style={{ padding: '4px 12px', fontSize: 11, background: '#ef4444', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>清空蒙版</button>
          </div>

          <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px dashed #99f6e4' }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>🎨 蒙版配置 (maskConfig)</div>
            <div style={{ color: '#6b7280', marginBottom: 4, fontSize: 11 }}>通过 operations.setMaskGizmoConfig 下发；涂抹/框选后点「生效蒙版」可观察最终颜色</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <span>maskColor:</span>
              <input type='color' value={maskColor} onChange={event => onMaskColorChange(event.target.value)} style={{ width: 32, height: 24, padding: 0, border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer', background: 'none' }} />
              <span style={{ color: '#6b7280', fontFamily: 'monospace' }}>{maskColor}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <span>maskBg:</span>
              <input type='color' value={maskBackgroundColor} onChange={event => onMaskBackgroundColorChange(event.target.value)} style={{ width: 32, height: 24, padding: 0, border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer', background: 'none' }} />
              <span style={{ color: '#6b7280', fontFamily: 'monospace' }}>{maskBackgroundColor}</span>
            </div>
            <button onClick={onApplyMaskColors} style={{ marginTop: 6, padding: '4px 12px', fontSize: 11, background: '#6A34FF', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>应用蒙版颜色</button>
            <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button onClick={() => onSetMaskImage(true)} style={{ padding: '4px 12px', fontSize: 11, background: '#14b8a6', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>设置蒙版图片 (maskImage)</button>
              <button onClick={() => onSetMaskImage(false)} style={{ padding: '4px 12px', fontSize: 11, background: '#ef4444', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>清除蒙版图片</button>
            </div>
          </div>
        </div>
      )}

      {currentState === 'itemCreate' && (
        <div style={{ padding: 8, background: '#eef2ff', borderRadius: 6, fontSize: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>➕ 元素创建</div>
          <div style={{ color: '#6b7280', marginBottom: 6 }}>选择创建类型后在画布上点击/拖拽创建</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {CREATE_TYPES.map(({ type, label }) => {
              const selected = createType === String(type);

              return (
                <button
                  key={type}
                  onClick={() => onCreateTypeChange(type, label)}
                  style={{ padding: '4px 10px', fontSize: 11, border: selected ? '2px solid #4f46e5' : '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer', background: selected ? '#e0e7ff' : '#fff', fontWeight: selected ? 600 : 400 }}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div style={{ color: '#6b7280', marginTop: 6 }}>当前类型: <strong>{createType}</strong></div>
        </div>
      )}
    </>
  );
}
