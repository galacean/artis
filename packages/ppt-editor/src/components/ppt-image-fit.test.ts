import { expect, it } from 'vitest';
import {
  formatPPTImageFit,
  parsePPTImageFit,
  PPT_IMAGE_POSITION_OPTIONS,
} from './ppt-image-fit';

it('maps the SVG default and stretch to user-facing fit modes', () => {
  expect(parsePPTImageFit(null)).toEqual({
    mode: 'contain',
    position: 'xMidYMid',
  });
  expect(parsePPTImageFit('none')).toEqual({
    mode: 'fill',
    position: 'xMidYMid',
  });
  expect(parsePPTImageFit('xMaxYMin')).toEqual({
    mode: 'contain',
    position: 'xMaxYMin',
  });
  expect(parsePPTImageFit('xMinYMax slice')).toEqual({
    mode: 'cover',
    position: 'xMinYMax',
  });
  expect(parsePPTImageFit('unknown')).toBeUndefined();
});

it('keeps all nine SVG alignments when changing fit mode or position', () => {
  expect(PPT_IMAGE_POSITION_OPTIONS).toHaveLength(9);
  for (const { value: position } of PPT_IMAGE_POSITION_OPTIONS) {
    for (const mode of ['contain', 'cover'] as const) {
      expect(parsePPTImageFit(formatPPTImageFit({ mode, position }))).toEqual({
        mode,
        position,
      });
    }
  }
  expect(formatPPTImageFit({ mode: 'fill', position: 'xMaxYMin' })).toBe(
    'none',
  );
});
