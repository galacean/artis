import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  FrameLayoutMode,
  PenEditMode,
  getRichTextSelectionOptions,
  ArtisItemType,
  isShapeItem,
  isPenItem,
} from '@galacean/artis';
import type { Artis, BaseArtis, ShapeDefinition, ItemPropertyPatch, SpriteFrameAnimation } from '@galacean/artis';
import type { DesignSystemUiLanguage } from '@galacean/design-system-ui';
import { DesignSystemSidePanel } from '@/ui-design-system/design-system-menu';
import { DesignSystemLanguageControl } from '@/ui-design-system/design-system-language-control';
import { PenModeToolbar, ToolIcon } from '../artis-page-controls';
import { SHAPE_TOOLS, PROPERTY_FIELD_LABELS, PROPERTY_FIELD_OPTIONS, PROPERTY_FIELD_PLACEHOLDERS } from '../artis-page-controls/constants';
import type { SelectedItemInfo } from './types';
import { getFrameAnimationPlayback } from '../artis-page-shell/frame-animation-playback';
import { getRichTextSelection, isRichTextInlineField, MIXED_RICH_TEXT_VALUE, parsePropertyColor } from '../artis-page-shell/rich-text-properties';

type PropertyColor = [number, number, number, number];

function PropertyColorInput ({ color, label, onChange }: {
  color: PropertyColor | null;
  label: string;
  onChange: (color: PropertyColor) => void;
}) {
  return <input type='color' aria-label={label} value={toHex(color)} onInput={event => onChange(fromHex(event.currentTarget.value))} />;
}

function TextColorField ({ label, value, fallback, onChange, onReset }: {
  label: string;
  value: string;
  fallback?: PropertyColor;
  onChange: (color: PropertyColor) => void;
  onReset?: () => void;
}) {
  const color = parsePropertyColor(value);
  const mixed = value === MIXED_RICH_TEXT_VALUE;
  const displayedColor = color ?? fallback;
  const opacity = color ? Number((color[3] * 100).toFixed(2)) : undefined;

  return (
    <div className='artis-property-color'>
      <PropertyColorInput
        color={displayedColor ?? null}
        label={label}
        onChange={([r, g, b, a]) => onChange([r, g, b, displayedColor?.[3] ?? a])}
      />
      {mixed && <span>mixed</span>}
      {color && (
        <input
          type='number'
          key={opacity}
          aria-label={label + '不透明度 (%)'}
          title='不透明度 (%)'
          min={0}
          max={100}
          step='any'
          defaultValue={opacity}
          onBlur={event => {
            const next = event.currentTarget.valueAsNumber;

            if (next >= 0 && next <= 100 && next !== opacity) {
              onChange([color[0], color[1], color[2], next / 100]);
            } else {
              event.currentTarget.value = String(opacity);
            }
          }}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.currentTarget.blur();
            }
          }}
        />
      )}
      {onReset && (value
        ? <button type='button' onClick={onReset}>跟随字色</button>
        : <span>跟随字色</span>)}
    </div>
  );
}

export type PropertiesModuleProps = {
  active: boolean;
  currentState: string;
  artis: BaseArtis | null;
  selectedInfo: SelectedItemInfo | null;
  editProps: Readonly<Record<string, string>>;
  designSystemArtis: Artis | null;
  designSystemSelected: boolean;
  designSystemLanguage: DesignSystemUiLanguage;
  onSwitchBackground: (type: 'color' | 'dot-board' | 'chess-board') => void;
  onPropertyDraftChange: (key: string, value: string) => void;
  onPropertyCommit: (key: string, value: string) => void;
  onBatchUpdateTextProperties: () => void;
  onToggleFrameLayoutMode: () => void;
  onDesignSystemLanguageChange: (language: DesignSystemUiLanguage) => void;
}

export function PropertiesModule ({
  active,
  artis,
  currentState,
  selectedInfo,
  editProps,
  designSystemArtis,
  designSystemSelected,
  designSystemLanguage,
  onSwitchBackground,
  onPropertyDraftChange,
  onPropertyCommit,
  onBatchUpdateTextProperties,
  onToggleFrameLayoutMode,
  onDesignSystemLanguageChange,
}: PropertiesModuleProps) {
  if (!active) {
    return null;
  }
  const selectedItem = selectedInfo && artis?.item.getArtisItem(selectedInfo.id);
  const richText = selectedItem && selectedItem.type === ArtisItemType.RICH_TEXT ? selectedItem : undefined;
  const textRange = richText && artis ? getRichTextSelection(artis, richText.id) : undefined;

  return (
    <>
      <div>
        <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>Background</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button onClick={() => onSwitchBackground('color')} style={{ flex: 1, padding: '6px 8px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer', background: '#fff' }}>Color</button>
          <button onClick={() => onSwitchBackground('dot-board')} style={{ flex: 1, padding: '6px 8px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer', background: '#fff' }}>Dot</button>
          <button onClick={() => onSwitchBackground('chess-board')} style={{ flex: 1, padding: '6px 8px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer', background: '#fff' }}>Chess</button>
        </div>
      </div>

      {(currentState === 'move' || (currentState === 'textEdit' && richText)) && selectedInfo ? (
        <>
          <div style={{ padding: 8, background: '#f8fafc', borderRadius: 6, fontSize: 12, flexShrink: 0 }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>{textRange ? '选中文字的样式' : `🎛️ 属性编辑 (${selectedInfo.type})`}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '60px 1fr', gap: 4, alignItems: 'center' }}>
              {Object.entries(editProps).map(([key, value]) => {
                const inputStyle = { padding: '2px 6px', fontSize: 11, border: '1px solid #d1d5db', borderRadius: 3 } as const;
                const inline = richText && isRichTextInlineField(key);
                const mixed = inline && value === MIXED_RICH_TEXT_VALUE;
                const fieldLabel = key === 'underline' && textRange ? '下划线' : PROPERTY_FIELD_LABELS[key] ?? key;
                const allowed = textRange && richText ? getRichTextSelectionOptions(richText.property, key) : undefined;
                const options = PROPERTY_FIELD_OPTIONS[key]?.filter(option => !allowed || allowed.includes(option.value));

                if (key === 'color' || key === 'outlineColor' || key === 'underlineColor') {
                  return (
                    <div key={key} style={{ display: 'contents', fontSize: 11 }}>
                      <span style={{ color: '#6b7280' }} title={key}>{fieldLabel}:</span>
                      <TextColorField
                        key={selectedInfo.id}
                        label={fieldLabel}
                        value={value}
                        fallback={key === 'underlineColor' ? parsePropertyColor(editProps.color ?? '') ?? richText?.property.color : richText?.property.color}
                        onChange={color => onPropertyCommit(key, color.join(','))}
                        onReset={key === 'underlineColor' ? () => onPropertyCommit(key, '') : undefined}
                      />
                    </div>
                  );
                }

                return (
                  <label key={key} style={{ display: 'contents', fontSize: 11 }}>
                    <span style={{ color: '#6b7280' }} title={key}>{fieldLabel}:</span>
                    {options ? (
                      <select
                        value={value}
                        onChange={event => {
                          onPropertyDraftChange(key, event.target.value);
                          onPropertyCommit(key, event.target.value);
                        }}
                        style={inputStyle}
                      >
                        {mixed && <option value={MIXED_RICH_TEXT_VALUE} disabled>mixed</option>}
                        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    ) : inline ? (
                      <input
                        key={value}
                        defaultValue={mixed ? '' : value}
                        placeholder={mixed ? MIXED_RICH_TEXT_VALUE : PROPERTY_FIELD_PLACEHOLDERS[key]}
                        onBlur={event => {
                          const next = event.currentTarget.value;

                          if (next !== (mixed ? '' : value)) {
                            event.currentTarget.value = mixed ? '' : value;
                            onPropertyCommit(key, next);
                          }
                        }}
                        onKeyDown={event => {
                          if (event.key === 'Enter') {
                            event.currentTarget.blur();
                          }
                        }}
                        style={inputStyle}
                      />
                    ) : selectedInfo.type === 'richtext' && key === 'text' ? (
                      <textarea
                        rows={4}
                        value={value}
                        onChange={event => onPropertyDraftChange(key, event.target.value)}
                        onBlur={event => onPropertyCommit(key, event.target.value)}
                        style={inputStyle}
                      />
                    ) : (
                      <input
                        value={value}
                        placeholder={PROPERTY_FIELD_PLACEHOLDERS[key]}
                        onChange={event => onPropertyDraftChange(key, event.target.value)}
                        onBlur={event => onPropertyCommit(key, event.target.value)}
                        onKeyDown={event => {
                          if (event.key === 'Enter') {
                            onPropertyCommit(key, event.currentTarget.value);
                          }
                        }}
                        style={inputStyle}
                      />
                    )}
                  </label>
                );
              })}
            </div>
            {selectedInfo.type === 'text' && (
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed #e5e7eb' }}>
                <button
                  onClick={onBatchUpdateTextProperties}
                  title='把 文本/字号/字重/字体样式/对齐/行高/颜色 打包成一条 text ItemSchema，走 item.updatePropertyBySchema 批量下发，同步 Player TextComponent 且仅产生一条 Command 历史（undo/redo 一次性回退全部字段），对照上方逐字段 item.updateProperty。'
                  style={{ width: '100%', padding: '6px 10px', fontSize: 14, border: '1px solid #0891b2', borderRadius: 4, cursor: 'pointer', background: '#ecfeff', color: '#0891b2', fontWeight: 600 }}
                >
                  批量修改文字属性(单Command)
                </button>
              </div>
            )}
            {selectedInfo.type === 'frame' && (
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed #e5e7eb' }}>
                <button
                  onClick={onToggleFrameLayoutMode}
                  style={{
                    width: '100%',
                    padding: '6px 10px',
                    fontSize: 12,
                    border: '1px solid #4f46e5',
                    borderRadius: 4,
                    cursor: 'pointer',
                    background: (selectedInfo.layoutMode ?? FrameLayoutMode.FREE) === FrameLayoutMode.AUTO ? '#e0e7ff' : '#fff',
                    color: '#4f46e5',
                    fontWeight: 600,
                  }}
                >
                  布局: {selectedInfo.layoutMode ?? FrameLayoutMode.FREE} ⇄ {(selectedInfo.layoutMode ?? FrameLayoutMode.FREE) === FrameLayoutMode.AUTO ? FrameLayoutMode.FREE : FrameLayoutMode.AUTO}
                </button>
              </div>
            )}
            {artis && selectedInfo.type === 'sprite' && (
              <SpriteFrameAnimationPanel key={selectedInfo.id} artis={artis} id={selectedInfo.id} />
            )}
          </div>
          {designSystemSelected && designSystemArtis && (
            <div className='artis-page-design-system-properties'>
              <DesignSystemLanguageControl language={designSystemLanguage} onChange={onDesignSystemLanguageChange} />
              <DesignSystemSidePanel artis={designSystemArtis} language={designSystemLanguage} fallback={null} />
            </div>
          )}
        </>
      ) : currentState !== 'shape' && currentState !== 'pen' && (
        <div className='artis-page-module-empty'>
          {selectedInfo ? '切换到底部 Move 工具后可编辑当前元素属性' : '请在画布或左侧图层中选择一个元素'}
        </div>
      )}
    </>
  );
}

const DEFAULT_ANIMATION: SpriteFrameAnimation = { row: 1, col: 1, duration: 1, animate: true, loop: true };
const PLAYBACK_LABELS = { ready: '播放', playing: '暂停', paused: '继续播放', ended: '重新播放' };
const subscribeIdle = () => () => {};

export function SpriteFrameAnimationPanel ({ artis, id }: { artis: BaseArtis; id: string }) {
  const [, refresh] = useState(0);

  useEffect(() => artis.on('item.propertychange', event => {
    if (event.id === id && event.propertyKeys.includes('frameAnimation')) {
      refresh(value => value + 1);
    }
  }), [artis, id]);

  const item = artis.item.getArtisItem(id);

  if (item?.type !== ArtisItemType.SPRITE) { return null; }

  const animation = item.property.frameAnimation;

  return (
    <FrameAnimationFields
      key={JSON.stringify(animation)}
      animation={animation}
      playback={animation?.animate && (animation.total ?? animation.row * animation.col) > 1 && (
        <FrameAnimationPlaybackButton artis={artis} id={id} />
      )}
      onCommit={async frameAnimation => {
        const command = artis.command.execute('item.updateProperty', { itemId: id, property: { frameAnimation } });

        await command.completion;

        return !command.failure;
      }}
    />
  );
}

function FrameAnimationPlaybackButton ({ artis, id }: { artis: BaseArtis; id: string }) {
  const store = getFrameAnimationPlayback(artis);
  const status = useSyncExternalStore(store?.subscribe ?? subscribeIdle, () => store?.items.get(id)?.status);

  return <button type='button' disabled={!status} onClick={() => store?.items.get(id)?.toggle()}>
    {PLAYBACK_LABELS[status ?? 'ready']}
  </button>;
}

function FrameAnimationFields ({ animation, playback, onCommit }: {
  animation?: SpriteFrameAnimation | null;
  playback: ReactNode;
  onCommit: (animation: SpriteFrameAnimation | null) => Promise<boolean>;
}) {
  const titleId = useId();
  const totalHintId = useId();
  const initial = animation ?? DEFAULT_ANIMATION;
  const [row, setRow] = useState(String(initial.row));
  const [col, setCol] = useState(String(initial.col));
  const [total, setTotal] = useState(animation?.total?.toString() ?? '');
  const [duration, setDuration] = useState(String(initial.duration ?? 1));
  const [animate, setAnimate] = useState(initial.animate);
  const [loop, setLoop] = useState(initial.loop ?? true);
  const [error, setError] = useState('');
  const capacity = Number(row) * Number(col);

  const commit = async (value: SpriteFrameAnimation | null) => {
    setError('');
    try {
      if (await onCommit(value)) { return; }
    } catch {
      // 同步拒绝与命令报告的失败使用同一条表单提示。
    }
    setError('保存帧动画设置失败，请重试。');
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!Number.isSafeInteger(capacity)) {
      setError('网格包含的帧数过多，请减少行数或列数。');

      return;
    }
    if (Number(duration) <= 0) {
      setError('单次播放时长必须大于 0 秒。');

      return;
    }
    void commit({
      row: Number(row),
      col: Number(col),
      total: total === '' ? undefined : Number(total),
      duration: Number(duration),
      animate,
      loop,
    });
  };

  return (
    <form className='artis-geometry-module artis-sprite-frame-animation' aria-labelledby={titleId} onSubmit={submit}>
      <strong id={titleId}>帧动画</strong>
      <p>将当前图片按网格切帧，从左到右、从上到下播放。</p>
      <div className='artis-sprite-frame-animation-fields'>
        <label><span>行数</span><input type='number' min='1' required value={row} onChange={event => setRow(event.target.value)} /></label>
        <label><span>列数</span><input type='number' min='1' required value={col} onChange={event => setCol(event.target.value)} /></label>
        <label>
          <span>总帧数</span>
          <input type='number' min='1' max={Number.isSafeInteger(capacity) && capacity > 0 ? capacity : undefined} value={total} aria-describedby={totalHintId} onChange={event => setTotal(event.target.value)} />
        </label>
        <label><span>时长（秒）</span><input type='number' min='0' step='any' required value={duration} onChange={event => setDuration(event.target.value)} /></label>
      </div>
      <p id={totalHintId}>总帧数留空时使用整个网格。</p>
      <div className='artis-geometry-actions'>
        <label><input type='checkbox' checked={animate} onChange={event => setAnimate(event.target.checked)} />启用帧动画</label>
        <label><input type='checkbox' checked={loop} disabled={!animate} onChange={event => setLoop(event.target.checked)} />循环</label>
      </div>
      <div className='artis-geometry-actions'>
        {playback}
        <button type='submit'>应用帧动画</button>
        {animation && <button type='button' onClick={() => { void commit(null); }}>移除帧动画</button>}
      </div>
      {error && <p className='artis-sprite-frame-animation-error' role='alert'>{error}</p>}
    </form>
  );
}

export function GeometryCreation ({ onSelectTool }: {
  onSelectTool: (tool: 'shape' | 'pen', primitive?: ShapeDefinition['type']) => void;
}) {
  return <section className='artis-geometry-module'>
    <strong>图形与路径</strong>
    <div className='artis-geometry-actions'>
      {SHAPE_TOOLS.map(tool => <button key={tool.type} type='button' onClick={() => onSelectTool('shape', tool.type)}>
        <ToolIcon kind={tool.type} />{tool.label}
      </button>)}
      <button type='button' onClick={() => onSelectTool('pen')}><ToolIcon kind='pen' />钢笔</button>
    </div>
  </section>;
}

type GeometryModuleProps = { artis: BaseArtis | null; active: boolean; currentState: string };
export function GeometryModule ({ artis, active, currentState }: GeometryModuleProps) {
  const [, refresh] = useState(0);

  useEffect(() => {
    if (!artis) { return; }
    const update = () => refresh(value => value + 1);
    const offData = artis.on('scene.datachange', update);
    const offSelection = artis.on('selection.change', update);
    const offMode = artis.editor2D.on('editmodechange', update);

    return () => { offData(); offSelection(); offMode(); };
  }, [artis]);
  if (!active || !artis) { return null; }
  const runtimeId = artis.selection.getSelectedIds()[0];
  const id = runtimeId ? artis.item.toElementId(runtimeId) : undefined;
  const item = id ? artis.item.getArtisItem(id) : undefined;
  const geometry = isShapeItem(item) || isPenItem(item) ? item : undefined;
  const mode = artis.editor2D.getActiveEditMode();
  const update = (property: ItemPropertyPatch) => { if (id) { artis.command.execute('item.updateProperty', { itemId: id, property }); } };
  const updateShape = (patch: object) => {
    if (isShapeItem(item)) { update({ shape: { ...item.property.shape, ...patch } }); }
  };
  const shapeActive = currentState === 'shape';
  const penActive = currentState === 'pen';

  if (!geometry && !shapeActive && !penActive) { return null; }

  return <section className='artis-geometry-module'>
    <strong>{penActive || geometry?.type === ArtisItemType.PEN ? '钢笔路径' : '造型属性'}</strong>
    {shapeActive && <p>拖动绘制造型。Shift 保持比例，Alt 从中心绘制。</p>}
    {penActive && <>
      <p>点击添加节点，拖动调整手柄。Enter 完成，Esc 取消。</p>
      <PenModeToolbar artis={artis} mode={mode} currentState={currentState} />
      {mode instanceof PenEditMode && <label>手柄联动 <select value={mode.handleMirrorMode} onChange={event => artis.operations.setPenHandleMirrorMode(event.target.value as 'none' | 'angle' | 'angle-length')}>
        <option value='none'>独立</option><option value='angle'>方向</option><option value='angle-length'>方向和长度</option>
      </select></label>}
    </>}
    {geometry && <>
      <label>填充 <PropertyColorInput color={geometry.property.fill} label='填充颜色' onChange={fill => update({ fill })} />
        <input type='checkbox' checked={geometry.property.fill !== null} onChange={event => update({ fill: event.target.checked ? [82, 136, 255, 1] : null })} />启用</label>
      <label>描边 <PropertyColorInput color={geometry.property.stroke} label='描边颜色' onChange={stroke => update({ stroke })} />
        <input type='checkbox' checked={geometry.property.stroke !== null} onChange={event => update({ stroke: event.target.checked ? [36, 46, 66, 1] : null })} />启用</label>
      <label>描边宽度 <input type='number' min='0' value={geometry.property.strokeWidth} onChange={event => update({ strokeWidth: Math.max(0, Number(event.target.value)) })} /></label>
      {isShapeItem(geometry) && <>
        <label>造型 <select value={geometry.property.shape.type} onChange={event => update({ shape: definition(event.target.value) })}>
          {SHAPE_TOOLS.map(tool => <option key={tool.type} value={tool.type}>{tool.label}</option>)}
        </select></label>
        {geometry.property.shape.type === 'rect' && <label>圆角半径（px） <input type='number' min='0' value={geometry.property.shape.roundness ?? 0} onChange={event => updateShape({ roundness: Math.max(0, Number(event.target.value)) })} /></label>}
        {('pointCount' in geometry.property.shape) && <label>顶点数量 <input type='number' min='3' max='64' value={geometry.property.shape.pointCount} onChange={event => updateShape({ pointCount: Math.max(3, Math.min(64, Number(event.target.value))) })} /></label>}
        {geometry.property.shape.type === 'star' && <label>内径比例 <input type='number' min='0.01' max='1' step='0.05' value={geometry.property.shape.innerRadiusRatio} onChange={event => updateShape({ innerRadiusRatio: Math.max(0.01, Math.min(1, Number(event.target.value))) })} /></label>}
      </>}
      {geometry.type === ArtisItemType.PEN && <>
        {!penActive && <div className='artis-geometry-actions'>
          <button type='button' onClick={() => artis.operations.openPenGizmo(true)}><ToolIcon kind='pen-edit' />编辑节点</button>
        </div>}
        <span>{geometry.property.path.points.length} 个节点 / {geometry.property.path.shapes.length} 条子路径</span>
      </>}
    </>}
  </section>;
}
function definition (type: string): ShapeDefinition {
  return type === 'polygon' ? { type, pointCount: 6 } : type === 'star' ? { type, pointCount: 5, innerRadiusRatio: 0.5 } : type === 'ellipse' ? { type } : { type: 'rect', roundness: 0 };
}
function toHex (color: [number, number, number, number] | null): string {
  return '#' + (color ?? [0, 0, 0, 1]).slice(0, 3).map(value => Math.round(value).toString(16).padStart(2, '0')).join('');
}
function fromHex (color: string): [number, number, number, number] {
  return [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16), 1];
}
