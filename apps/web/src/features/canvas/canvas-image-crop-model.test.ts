import { describe, expect, it } from 'vitest';
import { cropBoxForRatio, cropPixelSize, resizeCropPixels } from './canvas-image-crop-model';

describe('image crop dimensions', () => {
  const image = { width: 1200, height: 800 };

  it('fits an aspect preset inside the source and centers it', () => {
    const box = cropBoxForRatio(image, 1);

    expect(box).toEqual({ x: 1 / 6, y: 0, width: 2 / 3, height: 1 });
    expect(cropPixelSize(box, image)).toEqual({ width: 800, height: 800 });
  });

  it('resizes from the current top left and respects the aspect lock', () => {
    const box = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };

    expect(cropPixelSize(resizeCropPixels(box, image, 'width', 300, true), image)).toEqual({ width: 300, height: 200 });
    expect(cropPixelSize(resizeCropPixels(box, image, 'height', 300, false), image)).toEqual({ width: 600, height: 300 });
  });

  it('clamps locked dimensions together at the image boundary', () => {
    const box = { x: 0.5, y: 0.5, width: 0.25, height: 0.25 };

    expect(cropPixelSize(resizeCropPixels(box, image, 'width', 1000, true), image)).toEqual({ width: 600, height: 400 });
  });
});
