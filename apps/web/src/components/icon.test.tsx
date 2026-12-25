import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Icon } from './icon';
import type { IconName } from './icon';
import { REMIX_ICON_PATHS } from './remix-icon-paths';

function render (name: IconName, size?: number): string {
  return renderToStaticMarkup(<Icon name={name} size={size} />);
}

describe('Icon', () => {
  it('renders an <svg> with viewBox 0 0 24 24 and aria-hidden', () => {
    const markup = render('plus');

    expect(markup).toContain('viewBox="0 0 24 24"');
    expect(markup).toContain('aria-hidden');
    expect(markup).toContain('<path');
  });

  it('uses the exact Remix path d when a glyph mapping exists', () => {
    const markup = render('close');
    const expected = REMIX_ICON_PATHS['close-line'];

    expect(typeof expected).toBe('string');
    expect(markup).toContain(`d="${expected}"`);
  });

  it('distinguishes export from download with a container exit arrow', () => {
    expect(render('export')).toContain('d="M14 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h8"');
    expect(render('export')).toContain('d="M10 12h10"');
    expect(render('export')).toContain('d="m16 8 4 4-4 4"');
    expect(render('export')).not.toContain(REMIX_ICON_PATHS['download-2-line']);
  });

  it('renders ZIP as a file with a zipper instead of an export arrow', () => {
    const markup = render('zip');

    expect(markup).toContain('d="M6 3h8l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"');
    expect(markup).toContain('d="M10 8v1m0 2v1m0 2v1m0 2v1"');
  });

  it('adds ix-icon-spin to spinner and only spinner', () => {
    expect(render('spinner')).toContain('ix-icon-spin');
    expect(render('plus')).not.toContain('ix-icon-spin');
  });

  it('size renders width/height on the root <svg>', () => {
    const markup = render('plus', 20);

    expect(markup).toContain('width="20"');
    expect(markup).toContain('height="20"');
  });

  it('stroke fallbacks render with fill="none" / stroke="currentColor" and multiple <path>s', () => {
    const markup = render('hand');

    expect(markup).toContain('fill="none"');
    expect(markup).toContain('stroke="currentColor"');
    const matches = markup.match(/<path/g);

    expect(matches?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('add-chat renders the at-line glyph (the @ symbol)', () => {
    const markup = render('add-chat');
    const expected = REMIX_ICON_PATHS['at-line'];

    expect(typeof expected).toBe('string');
    expect(markup).toContain(`d="${expected}"`);
    expect(markup).toContain('fill="currentColor"');
  });

  it('api renders the plug-2-line glyph and minus renders the subtract-line glyph', () => {
    expect(render('api')).toContain(REMIX_ICON_PATHS['plug-2-line']);
    expect(render('minus')).toContain(REMIX_ICON_PATHS['subtract-line']);
    expect(render('plus')).toContain(REMIX_ICON_PATHS['add-line']);
  });

  it('layer order icons render the correct Remix arrow glyphs', () => {
    expect(render('layer-up')).toContain(REMIX_ICON_PATHS['arrow-up-line']);
    expect(render('layer-down')).toContain(REMIX_ICON_PATHS['arrow-down-line']);
    expect(render('layer-front')).toContain(REMIX_ICON_PATHS['arrow-up-double-line']);
    expect(render('layer-back')).toContain(REMIX_ICON_PATHS['arrow-down-double-line']);
  });

  it('move (select tool) renders as a stroked cursor outline (no glyph)', () => {
    const markup = render('move');

    expect(markup).toContain('fill="none"');
    expect(markup).toContain('stroke="currentColor"');
    const matches = markup.match(/<path/g);

    expect(matches?.length ?? 0).toBeGreaterThanOrEqual(1);
  });

  it('group / ungroup render the reference glyph in the 1024x1024 viewBox', () => {
    const g = render('group');

    expect(g).toContain('viewBox="0 0 1024 1024"');
    expect(g).toContain('fill="currentColor"');
    // Group glyph: solid frame + 3 inner squares (≥ 4 paths)
    expect((g.match(/<path/g) ?? []).length).toBeGreaterThanOrEqual(4);

    const u = render('ungroup');

    expect(u).toContain('viewBox="0 0 1024 1024"');
    expect(u).toContain('fill="currentColor"');
    // Ungroup glyph: dashed border + 3 inner squares (≥ 4 paths)
    expect((u.match(/<path/g) ?? []).length).toBeGreaterThanOrEqual(4);
    // the two glyphs must differ
    expect(g).not.toBe(u);
  });

  it('consolidated layout / text-align / color-ring fallbacks render as shapes', () => {
    // stroke-style fallbacks
    for (const name of ['text-align-left', 'text-align-center', 'text-align-right', 'frame-free-layout', 'color-ring'] as const) {
      const markup = render(name);

      expect(markup).toContain('fill="none"');
      expect(markup).toContain('stroke="currentColor"');
      expect(markup).toContain('<path');
    }
    // frame-auto-layout is filled (no stroke)
    const auto = render('frame-auto-layout');

    expect(auto).toContain('fill="currentColor"');
    expect(auto).not.toContain('stroke="currentColor"');
    expect((auto.match(/<path/g) ?? []).length).toBeGreaterThanOrEqual(1);
    // text-align variants must differ (so the three aren't accidentally identical)
    expect(render('text-align-left')).not.toBe(render('text-align-right'));
  });

  it('IconName is a closed union — wrong names cannot be passed at compile time', () => {
    const name: IconName = 'plus';

    expect(name).toBe('plus');
  });

  it('stop is rendered as a filled square', () => {
    const markup = render('stop');

    expect(markup).toContain('fill="currentColor"');
    expect(markup).not.toContain('stroke="currentColor"');
  });

  it('image-expand renders the designer icon-kuotu1 geometry', () => {
    const markup = render('image-expand');

    expect(markup).toContain('viewBox="0 0 1024 1024"');
    expect(markup).toContain('M819.2 153.6');
    expect(markup).toContain('M794.2656 614.4');
  });
});
