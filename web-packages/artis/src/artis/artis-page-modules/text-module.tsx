import type { SelectedItemInfo } from './types';

export const FONT_FAMILY_CALLBACK_SCENARIO = {
  initialText: '入文本请输',
  inputText: '1入文本请输',
  sourceFontFamily: 'AlimamaShuHeiTi-Bold',
  sourceFontUrl: 'https://gw.alipayobjects.com/hrn/font?bizType=common&fontFamily=AlimamaShuHeiTi-Bold&text=%E5%85%A5%E6%96%87%E6%9C%AC%E8%AF%B7%E8%BE%93',
  expectedFontFamily: 'AlimamaShuHeiTi-Bold',
} as const;

export type FontFamilyCallbackPayload = {
  itemId: string;
  fontFamily: string;
  fontUrl: string;
}

export type FontFamilyCallbackScenarioState = {
  status: 'idle' | 'loading' | 'ready' | 'passed' | 'failed' | 'error';
  itemId?: string;
  inputText?: string;
  callbackPayload?: FontFamilyCallbackPayload;
  error?: string;
}

const STATUS_STYLES: Record<FontFamilyCallbackScenarioState['status'], { label: string; color: string; background: string }> = {
  idle: { label: '未运行', color: '#64748b', background: '#f1f5f9' },
  loading: { label: '字体加载中', color: '#0369a1', background: '#e0f2fe' },
  ready: { label: '等待输入', color: '#a16207', background: '#fef9c3' },
  passed: { label: 'PASS', color: '#15803d', background: '#dcfce7' },
  failed: { label: 'FAIL', color: '#b91c1c', background: '#fee2e2' },
  error: { label: 'ERROR', color: '#b91c1c', background: '#fee2e2' },
};

export type TextModuleProps = {
  active: boolean;
  panelOpen: boolean;
  selectedInfo: SelectedItemInfo | null;
  fontFamily: string;
  fontUrl: string;
  scenario: FontFamilyCallbackScenarioState;
  onFontFamilyChange: (value: string) => void;
  onFontUrlChange: (value: string) => void;
  onApplyFontFamily: () => void;
  onCreateScenario: () => void;
  onInputScenario: () => void;
}

export function TextModule ({
  active,
  panelOpen,
  selectedInfo,
  fontFamily,
  fontUrl,
  scenario,
  onFontFamilyChange,
  onFontUrlChange,
  onApplyFontFamily,
  onCreateScenario,
  onInputScenario,
}: TextModuleProps) {
  if (!active) {
    return null;
  }

  const statusStyle = STATUS_STYLES[scenario.status];
  const busy = scenario.status === 'loading';
  const setupPayload = {
    itemId: scenario.itemId ?? '创建后生成',
    fontFamily: FONT_FAMILY_CALLBACK_SCENARIO.sourceFontFamily,
    fontUrl: FONT_FAMILY_CALLBACK_SCENARIO.sourceFontUrl,
  };

  return (
    <>
      {panelOpen && (
        <div style={{ padding: 8, background: '#ecfeff', borderRadius: 6, fontSize: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>🔤 修改文字字体</div>
          {selectedInfo ? (
            <>
              <div>元素: {selectedInfo.name}{selectedInfo.type !== 'text' && <span style={{ color: '#ef4444' }}>（当前非 text，请选中文本元素）</span>}</div>
              <div style={{ color: '#6b7280', marginTop: 2 }}>通过 <code>item.setFontFamily</code> 命令下发，支持撤销/重做</div>
              <div style={{ marginTop: 6 }}>
                <label style={{ fontSize: 11, color: '#6b7280' }}>字体名称 (fontFamily):</label>
                <input
                  value={fontFamily}
                  onChange={event => onFontFamilyChange(event.target.value)}
                  placeholder='字体名称'
                  style={{ width: '100%', marginTop: 2, padding: '4px 8px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 4 }}
                />
              </div>
              <div style={{ marginTop: 6 }}>
                <label style={{ fontSize: 11, color: '#6b7280' }}>字体地址 (fontUrl, 可选):</label>
                <input
                  value={fontUrl}
                  onChange={event => onFontUrlChange(event.target.value)}
                  placeholder='字体文件地址'
                  style={{ width: '100%', marginTop: 2, padding: '4px 8px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 4 }}
                />
              </div>
              <button
                onClick={onApplyFontFamily}
                disabled={selectedInfo.type !== 'text'}
                style={{ marginTop: 8, width: '100%', padding: '6px 12px', fontSize: 12, background: selectedInfo.type === 'text' ? '#0891b2' : '#cbd5e1', color: '#fff', border: 'none', borderRadius: 4, cursor: selectedInfo.type === 'text' ? 'pointer' : 'not-allowed' }}
              >
                修改字体
              </button>
            </>
          ) : <div style={{ color: '#6b7280' }}>请先选中文本(text)元素</div>}
        </div>
      )}

      <div
        data-testid='font-family-callback-scenario'
        style={{ padding: 10, border: '1px solid #bae6fd', borderRadius: 6, background: '#f8fafc', fontSize: 12 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ fontWeight: 600 }}>动态子集字体回调</div>
          <span
            data-testid='font-family-callback-result'
            style={{ flexShrink: 0, padding: '2px 6px', borderRadius: 4, color: statusStyle.color, background: statusStyle.background, fontSize: 10, fontWeight: 700 }}
          >
            {statusStyle.label}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 8 }}>
          <button
            data-testid='font-family-callback-setup'
            onClick={onCreateScenario}
            disabled={busy}
            style={{ minHeight: 32, padding: '5px 7px', border: '1px solid #0284c7', borderRadius: 4, background: '#fff', color: '#0369a1', cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.6 : 1, fontSize: 11, fontWeight: 600 }}
          >
            1. 创建并设置字体
          </button>
          <button
            data-testid='font-family-callback-input'
            onClick={onInputScenario}
            disabled={!scenario.itemId || busy || scenario.status === 'error'}
            style={{ minHeight: 32, padding: '5px 7px', border: '1px solid #16a34a', borderRadius: 4, background: '#fff', color: '#15803d', cursor: !scenario.itemId || busy || scenario.status === 'error' ? 'not-allowed' : 'pointer', opacity: !scenario.itemId || busy || scenario.status === 'error' ? 0.5 : 1, fontSize: 11, fontWeight: 600 }}
          >
            2. 输入“1”并校验
          </button>
        </div>
        <div style={{ marginTop: 8, color: '#475569', fontSize: 10 }}>item.setFontFamily</div>
        <pre style={{ margin: '3px 0 0', padding: 6, border: '1px solid #e2e8f0', borderRadius: 4, background: '#fff', whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: 9, lineHeight: 1.45 }}>
          {JSON.stringify(setupPayload, null, 2)}
        </pre>
        <div style={{ marginTop: 8, color: '#475569', fontSize: 10 }}>text.input 回调组装结果</div>
        <pre style={{ minHeight: 54, margin: '3px 0 0', padding: 6, border: '1px solid #e2e8f0', borderRadius: 4, background: '#fff', whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: 9, lineHeight: 1.45 }}>
          {scenario.callbackPayload ? JSON.stringify(scenario.callbackPayload, null, 2) : '等待 text.input 回调'}
        </pre>
        {scenario.inputText && <div style={{ marginTop: 5, color: '#64748b', fontSize: 10 }}>输入文本: {scenario.inputText}</div>}
        {scenario.status === 'passed' && (
          <div style={{ marginTop: 6, color: '#15803d', fontWeight: 600 }}>返回字体符合预期：{FONT_FAMILY_CALLBACK_SCENARIO.expectedFontFamily}</div>
        )}
        {scenario.status === 'failed' && (
          <div style={{ marginTop: 6, color: '#b91c1c', fontWeight: 600 }}>text.input 返回内容不符合预期</div>
        )}
        {scenario.error && <div style={{ marginTop: 6, color: '#b91c1c', wordBreak: 'break-word' }}>{scenario.error}</div>}
      </div>
    </>
  );
}
