import type { MarkdownDesignPreset } from './markdown-design-presets';

export function DesignTokenPreviewPage ({ preset }: { preset: MarkdownDesignPreset }) {
  const tokens = preset.tokens;
  const colors = [
    ['Primary', tokens.primary],
    ['Canvas', tokens.canvas],
    ['Surface Card', tokens.surfaceCard],
    ['Soft Surface', tokens.surfaceSoft],
    ['Ink', tokens.ink],
    ['Dark Surface', tokens.surfaceDark],
  ];

  return (
    <div
      data-artis-html-editing-interactive="true"
      style={{
        minHeight: 500,
        background: tokens.canvas,
        color: tokens.ink,
        fontFamily: tokens.fontBody,
      }}
    >
      <section style={{ padding: 24, borderBottom: `1px solid ${tokens.hairline}` }}>
        <div>
          <div style={{ marginBottom: 10, color: tokens.primary, fontSize: 12, fontWeight: 700, letterSpacing: 1.2, textTransform: 'uppercase' }}>AI Generated Tokens</div>
          <h1 style={{ margin: 0, fontFamily: tokens.fontDisplay, fontWeight: 600, fontSize: 42, lineHeight: 1.04 }}>{preset.label} token page</h1>
          <p style={{ margin: '14px 0 18px', color: tokens.body, lineHeight: 1.6 }}>根据当前 DESIGN.md 抽取色彩、字体、圆角与基础组件规则，并生成可复用的 UI token。</p>
          <button style={{ border: 0, borderRadius: tokens.radiusMd, padding: '11px 18px', background: tokens.primary, color: '#fff', fontWeight: 700 }}>Use tokens</button>
        </div>
      </section>
      <section style={{ padding: 24 }}>
        <h2 style={{ margin: '0 0 14px', fontFamily: tokens.fontDisplay, fontSize: 28, fontWeight: 600 }}>Color tokens</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          {colors.map(([name, color]) => (
            <div key={name} style={{ borderRadius: tokens.radiusLg, overflow: 'hidden', border: `1px solid ${tokens.hairline}`, background: tokens.surfaceCard }}>
              <div style={{ height: 72, background: color }} />
              <div style={{ padding: 12 }}>
                <strong style={{ display: 'block' }}>{name}</strong>
                <span style={{ color: tokens.muted, fontFamily: '"JetBrains Mono", ui-monospace, monospace', fontSize: 12 }}>{color}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
