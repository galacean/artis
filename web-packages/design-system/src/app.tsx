import { useEffect, useMemo, useState } from 'react';
import { parseDesignSystemMarkdown } from '@galacean/design-system';
import type { DesignMdTheme } from '@galacean/design-system';
import {
  DesignSystemPreview,
  DesignSystemThemePalette,
} from '@galacean/design-system-ui';
import { resolveFontStylesheetUrls } from '../../font-stylesheets';
import { DESIGN_MD_SAMPLES } from './samples';
import { DesignSystemGuidelinePreview } from './design-system-guideline-preview';
import { SAMPLE_DESIGN_MD } from './sample';

const FALLBACK_SAMPLE = {
  id: 'precision-logic',
  label: 'Precision Logic',
  filename: 'inline-sample.md',
  source: SAMPLE_DESIGN_MD,
};
const DESIGN_MD_SAMPLE_OPTIONS = DESIGN_MD_SAMPLES.length > 0
  ? DESIGN_MD_SAMPLES
  : [FALLBACK_SAMPLE];

export function App () {
  const initialSample = DESIGN_MD_SAMPLE_OPTIONS[0] ?? FALLBACK_SAMPLE;
  const [selectedSampleId, setSelectedSampleId] = useState(initialSample.id);
  const [source, setSource] = useState(initialSample.source);
  const parsed = useMemo(() => parseDesignSystemMarkdown(source), [source]);
  const selectedSample = useMemo(() => (
    DESIGN_MD_SAMPLE_OPTIONS.find(sample => sample.id === selectedSampleId) ?? null
  ), [selectedSampleId]);
  const [theme, setTheme] = useState<DesignMdTheme>(() => parsed.theme);
  const [appliedGuidelineTheme, setAppliedGuidelineTheme] = useState<DesignMdTheme>(() => parsed.theme);
  const hasPendingTheme = theme !== appliedGuidelineTheme;

  useEffect(() => {
    setTheme(parsed.theme);
    setAppliedGuidelineTheme(parsed.theme);
  }, [parsed]);

  return (
    <main className="page">
      <section className="intro">
        <div>
          <span className="eyebrow">DESIGN.md browser preview</span>
          <h1>Live design system specimen</h1>
          <p>
            浏览器直接解析 DESIGN.md，并将官方 lint 结果转换为语义 token、主题和可视化规范。
          </p>
        </div>
        <div className="meta">
          <strong>{parsed.title}</strong>
          <span>{parsed.colors.length} color tokens · {parsed.lint.summary.warnings} warnings</span>
        </div>
      </section>

      <section className="workspace">
        <section className="source-panel editor-panel">
          <div className="sample-selector">
            <div className="sample-selector-row">
              <label htmlFor="design-md-sample">DESIGN.md source</label>
              <select
                id="design-md-sample"
                aria-label="DESIGN.md sample"
                value={selectedSampleId}
                onChange={event => {
                  const nextSample = DESIGN_MD_SAMPLE_OPTIONS.find(sample => sample.id === event.target.value);

                  if (!nextSample) {
                    return;
                  }
                  setSelectedSampleId(nextSample.id);
                  setSource(nextSample.source);
                }}
              >
                {DESIGN_MD_SAMPLE_OPTIONS.map(sample => (
                  <option key={sample.id} value={sample.id}>
                    {sample.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sample-selector-meta">
              <span>{selectedSample?.filename ?? 'custom'}</span>
              <span>{parsed.lint.summary.errors} errors</span>
              <span>{parsed.lint.summary.warnings} warnings</span>
            </div>
          </div>
          <textarea
            aria-label="DESIGN.md"
            value={source}
            readOnly
            spellCheck={false}
          />
        </section>
        <section className="design-system-stage">
          <DesignSystemPreview designMd={source} theme={theme} />
          <DesignSystemThemePalette
            className="theme-palette-panel"
            theme={theme}
            resolveFontStylesheetUrls={resolveFontStylesheetUrls}
            onThemeChange={setTheme}
            onReset={() => {
              setTheme(parsed.theme);
            }}
          />
        </section>
      </section>
      <section className="design-guideline-preview-area">
        <header className="design-guideline-preview-toolbar">
          <div>
            <span className="eyebrow">Applied specification</span>
            <h2>Design system guideline</h2>
          </div>
          <button
            type="button"
            className={hasPendingTheme ? 'apply-theme-button pending' : 'apply-theme-button'}
            disabled={!hasPendingTheme}
            onClick={() => {
              setAppliedGuidelineTheme(theme);
            }}
          >
            {hasPendingTheme ? '应用新样式' : '样式已应用'}
          </button>
        </header>
        <DesignSystemGuidelinePreview
          parsed={parsed}
          theme={appliedGuidelineTheme}
        />
      </section>
    </main>
  );
}
