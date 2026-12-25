import { describe, expect, it } from 'vitest';
import type { MediaModelDescriptor } from '@galacean/artis-app-protocol';
import { buildExpandClientRequestId, expandBoxForRatio, expandBoxForTargetSize, expandBoxFromMargins, expandModelAvailabilityMessage, expandModelDescriptors, expandPixelMargins, expandTargetSize, providerImageSize, resizeExpandMargin } from './canvas-image-expand-model';

describe('canvas image expand model', () => {
  const image = { width: 1000, height: 500 };

  it('converts centered and one-sided boxes to pixel margins', () => {
    expect(expandPixelMargins({ x: -0.1, y: -0.2, width: 1.3, height: 1.6 }, image)).toEqual({ left: 100, top: 100, right: 200, bottom: 200 });
    expect(expandPixelMargins({ x: 0, y: 0, width: 1.2, height: 1 }, image)).toEqual({ left: 0, top: 0, right: 200, bottom: 0 });
  });

  it('round trips margins and computes padded dimensions', () => {
    const margins = { left: 20, top: 30, right: 40, bottom: 50 };
    const box = expandBoxFromMargins(image, margins);

    expect(expandPixelMargins(box, image)).toEqual(margins);
    expect(expandTargetSize(image, margins)).toMatchObject({ width: 1060, height: 580 });
    expect(resizeExpandMargin(box, image, 'right', 80)).toEqual(expandBoxFromMargins(image, { ...margins, right: 80 }));
  });

  it('creates a centered box for a requested target ratio', () => {
    const box = expandBoxForRatio(image, 1);

    expect(expandPixelMargins(box, image)).toEqual({ left: 0, top: 250, right: 0, bottom: 250 });
  });

  it('resizes the target canvas like the designer size input', () => {
    const box = expandBoxFromMargins(image, { left: 20, top: 30, right: 40, bottom: 50 });

    expect(expandPixelMargins(expandBoxForTargetSize(box, image, { width: 1200, height: 700 }, false), image)).toEqual({ left: 20, top: 30, right: 180, bottom: 170 });
    expect(expandPixelMargins(expandBoxForTargetSize(box, image, { width: 1200, height: 700 }, true), image)).toEqual({ left: 100, top: 100, right: 100, bottom: 100 });
  });

  it('chooses provider output shape and stable request IDs', () => {
    expect(providerImageSize({ width: 1600, height: 900 })).toBe('1536x1024');
    expect(providerImageSize({ width: 600, height: 1000 })).toBe('1024x1536');
    expect(buildExpandClientRequestId('p', 'i', 'artis-resource:988b3261eba9f563fa1473cc914d7f4fb97f4084863dedda7daf1b3191b50979.png', { left: 1, top: 2, right: 3, bottom: 4 }, 'gpt-image-1'))
      .toBe('p:i:artis-resource:988b3261eba9f563fa1473cc914d7f4fb97f4084863dedda7daf1b3191b50979.png:1:2:3:4:gpt-image-1');
  });

  it('explains missing versus incompatible inpaint configuration', () => {
    expect(expandModelAvailabilityMessage([])).toContain('custom-image 或 custom-gateway');
    expect(expandModelAvailabilityMessage([{
      id: 'qwen-image-3.0', label: 'qwen-image-3.0', hint: '', providerId: 'custom-image', surface: 'image', capabilities: ['t2i', 'i2i'],
    }])).toContain('不支持 mask Inpaint');
  });

  it('allows GPT Image models exposed by custom-gateway', () => {
    const models: MediaModelDescriptor[] = [
      { id: 'gpt-image-2', label: 'gpt-image-2', hint: '', providerId: 'custom-gateway', surface: 'image', capabilities: ['t2i', 'i2i', 'inpaint'] },
      { id: 'qwen-image-3.0', label: 'qwen-image-3.0', hint: '', providerId: 'custom-image', surface: 'image', capabilities: ['t2i', 'i2i'] },
    ];

    expect(expandModelDescriptors(models)).toEqual([models[0]]);
    expect(expandModelAvailabilityMessage(models)).toContain('qwen-image-3.0');
  });
});
