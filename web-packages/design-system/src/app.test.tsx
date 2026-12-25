import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';

import { App } from './app';

describe('design system app source editor', () => {
  test('renders the DESIGN.md source as read-only sample text', () => {
    const html = renderToStaticMarkup(<App />);
    const designMdTextarea = /<textarea[^>]*aria-label="DESIGN\.md"[^>]*>/i.exec(html)?.[0];

    expect(designMdTextarea).toBeDefined();
    expect(designMdTextarea).toMatch(/\sreadonly(?:=|\s|>)/i);
  });

  test('renders the extracted guideline specimen from DESIGN.md', () => {
    const html = renderToStaticMarkup(<App />);
    const applyButtonIndex = html.indexOf('class="apply-theme-button"');
    const guidelineIndex = html.indexOf('class="design-guideline-preview"');

    expect(html).toContain('design-guideline-preview');
    expect(html).toContain('字体排版');
    expect(html).toContain('调色板');
    expect(html).toContain('样式已应用');
    expect(html).toContain('class="apply-theme-button" disabled=""');
    expect(applyButtonIndex).toBeGreaterThan(-1);
    expect(applyButtonIndex).toBeLessThan(guidelineIndex);
    expect(html).not.toContain('Lint artifact JSON');
    expect(html).not.toContain('html-preview-shell');
  });
});
