import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  DesignSystemCardPreview,
} from './design-system-card-content';

describe('DesignSystemCardPreview', () => {
  it('renders loading before the source reaches final', () => {
    const html = renderToStaticMarkup(
      <DesignSystemCardPreview
        source={{
          frontMatter: {},
          markdownBody: '',
          phase: 'prefill',
        }}
      />,
    );

    expect(html).toContain('artis-ds-ui-preview-loading');
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('artis-ds-ui-preview-board');
  });

  it('keeps patching source in loading state', () => {
    const html = renderToStaticMarkup(
      <DesignSystemCardPreview
        source={{
          frontMatter: {},
          markdownBody: '',
          phase: 'patching',
        }}
      />,
    );

    expect(html).toContain('artis-ds-ui-preview-loading');
    expect(html).not.toContain('artis-ds-ui-preview-board');
  });

  it('uses markdown tokens while preserving the phase from source', () => {
    const html = renderToStaticMarkup(
      <DesignSystemCardPreview
        markdown={`---
name: Burger King
colors:
  primary: "#D62300"
  on-primary: "#FFFFFF"
  secondary: "#FFC72C"
  on-secondary: "#2C1A0E"
  tertiary: "#0066B1"
  on-tertiary: "#FFFFFF"
---
# Burger King`}
        source={{
          phase: 'final',
        }}
      />,
    );

    expect(html).toContain('#D62300');
    expect(html).toContain('artis-ds-ui-preview-board');
    expect(html).toContain('artis-ds-ui-preview-final');
    expect(html).not.toContain('Burger King');
    expect(html).not.toContain('artis-ds-ui-preview-caption');
    expect(html).not.toContain('Design System Preview');
    expect(html).not.toContain('#345DFF');
  });

  it('treats resolved markdown without an explicit source as final', () => {
    const html = renderToStaticMarkup(
      <DesignSystemCardPreview
        markdown={`---
name: Product
colors:
  primary: "#1457FF"
---
# Product`}
      />,
    );

    expect(html).toContain('artis-ds-ui-preview-board');
    expect(html).toContain('artis-ds-ui-preview-final');
  });
});
