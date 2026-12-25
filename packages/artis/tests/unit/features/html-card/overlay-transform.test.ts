import { test, expect, describe } from 'vitest';
import { Box2, Vector2, getBoxTransform, getTransformedBox, getBoxTransformFromBox } from '../../../../src/shared';
import { getCardOverlayBoxStyle, isPointInCardOverlayBox } from '../../../../src/features/html-card/overlay-transform';

describe('getCardOverlayBoxStyle', () => {
  test('keeps HTML layout size at the serialized card size', () => {
    const box = new Box2(new Vector2(10, 20), new Vector2(410, 260));
    const transform = getBoxTransformFromBox(box)!;

    expect(getCardOverlayBoxStyle(box, transform, 200, 120)).toEqual({
      left: '0px',
      top: '0px',
      width: '200px',
      height: '120px',
      contentWidth: 200,
      contentHeight: 120,
      transform: 'matrix(2, 0, 0, 2, 10, 20)',
    });
  });

  test('separates resize layout size from viewport scale', () => {
    const box = new Box2(new Vector2(10, 20), new Vector2(134, 94.4));
    const transform = getBoxTransformFromBox(box)!;

    expect(getCardOverlayBoxStyle(box, transform, 400, 240)).toEqual({
      left: '0px',
      top: '0px',
      width: '400px',
      height: '240px',
      contentWidth: 400,
      contentHeight: 240,
      transform: 'matrix(0.31, 0, 0, 0.31, 10, 20)',
    });
  });

  test('uses explicit transformed corners for CSS matrix and exact hit testing', () => {
    const points = [
      new Vector2(100, 50),
      new Vector2(300, 150),
      new Vector2(250, 250),
      new Vector2(50, 150),
    ];
    const transform = getBoxTransform(points)!;
    const box = getTransformedBox(transform);

    expect(getCardOverlayBoxStyle(box, transform, 200, 100).transform)
      .toBe('matrix(1, 0.5, -0.5, 1, 100, 50)');
    expect(isPointInCardOverlayBox(box, transform, new Vector2(175, 150))).toBe(true);
    expect(isPointInCardOverlayBox(box, transform, new Vector2(60, 60))).toBe(false);
  });
});
