import { useState } from 'react';
import type { LoadingIconSize } from '@galacean/artis';

const SVG_EXAMPLES = [
  {
    label: '分片动画',
    url: 'https://mdn.alipayobjects.com/huamei_ixsp8m/afts/img/A*ij2RRrzTaKQAAAAAe_AAAAgAev-aAQ/original',
    width: 50,
    height: 40,
  },
  {
    label: '旋转圆环',
    url: 'https://mdn.alipayobjects.com/huamei_ixsp8m/afts/img/A*VKpeSog_Y-QAAAAAHaAAAAgAev-aAQ/original',
    width: 48,
    height: 48,
  },
  { label: '解码失败（测试回退）', url: 'data:image/svg+xml,%3Csvg', width: 50, height: 40 },
];

type LoadingSvgContent = { type: 'image'; url: string; iconSize?: LoadingIconSize };
export type LoadingDemoContent = { type: 'text' } | LoadingSvgContent;

export type LoadingModuleProps = {
  active: boolean;
  hasSelection: boolean;
  hasActiveLoadingGizmo: boolean;
  canCreateTarget: boolean;
  text: string;
  positionEnabled: boolean;
  positionX: number;
  positionY: number;
  onCreateTarget: (content: LoadingSvgContent) => void;
  onTextChange: (value: string) => void;
  onPositionEnabledChange: (enabled: boolean) => void;
  onPositionXChange: (value: number) => void;
  onPositionYChange: (value: number) => void;
  onOpen: (content: LoadingDemoContent) => void;
  onUpdate: (content: LoadingDemoContent) => void;
  onClose: () => void;
}

const rowStyle = { display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr)', gap: 6, alignItems: 'center', marginTop: 7, fontSize: 11, color: '#475569' };
const inputStyle = { boxSizing: 'border-box' as const, width: '100%', minWidth: 0, padding: '5px 7px', fontSize: 11, border: '1px solid #bfdbfe', borderRadius: 4 };
const fieldPairStyle = { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 };
const buttonStyle = { padding: '6px 8px', fontSize: 11, border: '1px solid #94a3b8', borderRadius: 4, background: '#fff', color: '#475569' };
const hintStyle = { marginTop: 5, fontSize: 11, color: '#475569' };

export function LoadingModule ({
  active,
  hasSelection,
  hasActiveLoadingGizmo,
  canCreateTarget,
  text,
  positionEnabled,
  positionX,
  positionY,
  onCreateTarget,
  onTextChange,
  onPositionEnabledChange,
  onPositionXChange,
  onPositionYChange,
  onOpen,
  onUpdate,
  onClose,
}: LoadingModuleProps) {
  const [type, setType] = useState<LoadingDemoContent['type']>('image');
  const [example, setExample] = useState(SVG_EXAMPLES[0]);
  const [fit, setFit] = useState(false);
  const [widthInput, setWidthInput] = useState(String(example.width));
  const [heightInput, setHeightInput] = useState(String(example.height));
  const width = Number(widthInput);
  const height = Number(heightInput);
  const isWidthValid = Number.isSafeInteger(width) && width > 0;
  const isHeightValid = Number.isSafeInteger(height) && height > 0;
  const isSizeValid = fit || (isWidthValid && isHeightValid);
  const svg: LoadingSvgContent = { type: 'image', url: example.url, iconSize: fit ? undefined : { width, height } };
  const content: LoadingDemoContent = type === 'image' ? svg : { type };
  const isPositionValid = !positionEnabled || [positionX, positionY].every(Number.isFinite);
  const canApply = (type === 'text' || isSizeValid) && isPositionValid;

  if (!active) {
    return null;
  }

  return (
    <div style={{ padding: 8, border: '1px solid #60a5fa', borderRadius: 6, background: '#eff6ff' }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: '#1d4ed8' }}>Loading Gizmo</div>
        <button
          type='button'
          disabled={!canCreateTarget || !isSizeValid || !isPositionValid}
          onClick={() => { setType('image'); onCreateTarget(svg); }}
          style={buttonStyle}
        >
          创建并显示 SVG 示例
        </button>
      </div>
      {!hasSelection && !hasActiveLoadingGizmo && (
        <div style={hintStyle}>{canCreateTarget ? '选择已有元素，或在画布中央创建示例。' : '画布就绪后即可创建示例。'}</div>
      )}
      <label style={rowStyle}>
        <span>提示类型</span>
        <select
          value={type}
          onChange={event => setType(event.target.value === 'image' ? 'image' : 'text')}
          style={inputStyle}
        >
          <option value='text'>文本</option>
          <option value='image'>SVG 贴图</option>
        </select>
      </label>
      {type === 'image' && (
        <>
          <label style={rowStyle}>
            <span>SVG 示例</span>
            <select
              value={example.label}
              onChange={event => {
                const next = SVG_EXAMPLES[event.target.selectedIndex];

                setExample(next);
                setWidthInput(String(next.width));
                setHeightInput(String(next.height));
              }}
              style={inputStyle}
            >
              {SVG_EXAMPLES.map(item => <option key={item.label}>{item.label}</option>)}
            </select>
          </label>
          <label style={rowStyle}>
            <span>显示尺寸</span>
            <select value={fit ? 'fit' : 'fixed'} onChange={event => setFit(event.target.value === 'fit')} style={inputStyle}>
              <option value='fixed'>固定宽高</option>
              <option value='fit'>适应元素</option>
            </select>
          </label>
          {!fit && <div style={fieldPairStyle}>
            <label style={rowStyle}>
              <span>宽度（px）</span>
              <input
                type='number'
                min={1}
                step={1}
                value={widthInput}
                aria-invalid={!isWidthValid}
                onChange={event => setWidthInput(event.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={rowStyle}>
              <span>高度（px）</span>
              <input
                type='number'
                min={1}
                step={1}
                value={heightInput}
                aria-invalid={!isHeightValid}
                onChange={event => setHeightInput(event.target.value)}
                style={inputStyle}
              />
            </label>
          </div>}
          <div style={hintStyle}>
            {fit ? '按 SVG 原始比例适应可用区域。' : isSizeValid ? '按指定宽高显示，空间不足时等比缩小。' : '宽度和高度须为大于 0 的整数。'}
          </div>
        </>
      )}
      <label style={rowStyle}>
        <span>{type === 'image' ? '回退文字' : '提示文字'}</span>
        <input type='text' value={text} onChange={event => onTextChange(event.target.value)} style={inputStyle} />
      </label>
      {type === 'image' && <div style={hintStyle}>等待加载或解码失败时显示回退文字。切换示例后点「更新」可替换贴图。</div>}
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 7, fontSize: 11, color: '#475569' }}>
        <input
          type='checkbox'
          checked={positionEnabled}
          onChange={event => onPositionEnabledChange(event.target.checked)}
        />
        自定义位置
      </label>
      {positionEnabled && (
        <div style={fieldPairStyle}>
          <label style={rowStyle}>
            <span>X（px）</span>
            <input type='number' step='any' value={positionX} onChange={event => onPositionXChange(Number(event.target.value))} style={inputStyle} />
          </label>
          <label style={rowStyle}>
            <span>Y（px）</span>
            <input type='number' step='any' value={positionY} onChange={event => onPositionYChange(Number(event.target.value))} style={inputStyle} />
          </label>
        </div>
      )}
      <div style={hintStyle}>
        {positionEnabled ? '以元素包围盒左上角为原点，向右、向下为正。' : type === 'image' ? '贴图区域在元素上居中。' : '使用当前提示位置，新提示默认居中。'}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginTop: 8 }}>
        <button
          type='button'
          aria-label='显示 Loading Gizmo'
          onClick={() => onOpen(content)}
          disabled={!hasSelection || !canApply}
          style={{ ...buttonStyle, borderColor: '#2563eb', background: '#2563eb', color: '#fff', fontWeight: 600, opacity: hasSelection && canApply ? 1 : 0.5 }}
        >
          显示
        </button>
        <button
          type='button'
          aria-label='更新 Loading Gizmo'
          onClick={() => onUpdate(content)}
          disabled={!hasActiveLoadingGizmo || !canApply}
          style={{ ...buttonStyle, opacity: hasActiveLoadingGizmo && canApply ? 1 : 0.5 }}
        >
          更新
        </button>
        <button type='button' aria-label='关闭 Loading Gizmo' onClick={onClose} disabled={!hasActiveLoadingGizmo} style={{ ...buttonStyle, opacity: hasActiveLoadingGizmo ? 1 : 0.5 }}>
          关闭
        </button>
      </div>
    </div>
  );
}
