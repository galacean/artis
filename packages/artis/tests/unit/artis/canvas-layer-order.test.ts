// @vitest-environment jsdom
import { test, expect, describe } from 'vitest';

import {
  ARTIS_CANVAS_LAYER_Z_INDEX,
  applyArtisCanvasLayerOrder,
} from '../../../src/artis/canvas-layer-order';

describe('Artis canvas layer order', () => {
  test('keeps activated HTML content above the Gesture interaction layer', () => {
    const gesture = document.createElement('div');
    const htmlCard = document.createElement('div');

    htmlCard.style.pointerEvents = 'none';
    const activeContent = document.createElement('div');

    activeContent.style.pointerEvents = 'auto';
    htmlCard.appendChild(activeContent);

    applyArtisCanvasLayerOrder({ gesture, htmlCard });

    expect(Number(gesture.style.zIndex)).toBe(ARTIS_CANVAS_LAYER_Z_INDEX.gesture);
    expect(Number(htmlCard.style.zIndex)).toBe(ARTIS_CANVAS_LAYER_Z_INDEX.htmlCard);
    expect(Number(htmlCard.style.zIndex)).toBeGreaterThan(Number(gesture.style.zIndex));
    expect(htmlCard.style.pointerEvents).toBe('none');
    expect(activeContent.style.pointerEvents).toBe('auto');
    expect(gesture.dataset.artisCanvasLayer).toBe('gesture');
    expect(htmlCard.dataset.artisCanvasLayer).toBe('html-card');
  });
});
