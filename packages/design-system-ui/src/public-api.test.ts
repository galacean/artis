import { describe, expect, test } from 'vitest';

import * as designSystemUi from './index';

describe('design-system-ui public boundary', () => {
  test('exports the HTML element quick-edit surface', () => {
    expect(designSystemUi.HtmlElementQuickEditPanel).toBeTypeOf('function');
    expect(designSystemUi.COMMON_STYLE_SECTIONS.length).toBeGreaterThan(0);
    expect(designSystemUi.TEXT_STYLE_SECTIONS.length).toBeGreaterThan(0);
  });

  test('does not export demo HTML prototype generators', () => {
    expect(designSystemUi).not.toHaveProperty('renderHtmlPrototypeFinalDocument');
    expect(designSystemUi).not.toHaveProperty('createHtmlIntentPlan');
  });

  test('exports only the neutral stream loading shell', () => {
    expect(designSystemUi.createHtmlStreamLoadingShellDocument).toBeTypeOf('function');
    expect(designSystemUi).not.toHaveProperty('createHtmlStreamLoadingPreviewDocument');
  });
});
