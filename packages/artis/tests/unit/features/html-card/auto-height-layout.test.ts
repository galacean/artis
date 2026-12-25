import { it, expect, describe } from 'vitest';

import {
  clampCardAutoHeight,
  trackAutoHeightFeedback,
  resolveTopAnchoredCardPosition,
} from '../../../../src/features/html-card/auto-height-layout';

describe('resolveTopAnchoredCardPosition', () => {
  it('keeps the visual top fixed for a scaled card', () => {
    expect(resolveTopAnchoredCardPosition({
      nextHeight: 1000,
      position: [120, 900],
      previousHeight: 667,
      scaleY: 2,
    })).toEqual([120, 1233]);
  });
});

describe('clampCardAutoHeight', () => {
  it('limits auto height to 32 times the initial logical height', () => {
    expect(clampCardAutoHeight(1_000_000, 667)).toBe(21_344);
  });
});

describe('trackAutoHeightFeedback', () => {
  it('stops the third repeated positive feedback step', () => {
    const first = trackAutoHeightFeedback(undefined, 600, 800);
    const second = trackAutoHeightFeedback(first.feedback, 800, 1000);
    const third = trackAutoHeightFeedback(second.feedback, 1000, 1200);

    expect(first.loopDetected).toBe(false);
    expect(second.loopDetected).toBe(false);
    expect(third.loopDetected).toBe(true);
  });

  it('stops the third repeated proportional feedback step', () => {
    const first = trackAutoHeightFeedback(undefined, 600, 660);
    const second = trackAutoHeightFeedback(first.feedback, 660, 726);
    const third = trackAutoHeightFeedback(second.feedback, 726, 798.6);

    expect(first.loopDetected).toBe(false);
    expect(second.loopDetected).toBe(false);
    expect(third.loopDetected).toBe(true);
  });

  it('does not join equal growth steps measured at different widths', () => {
    const first = trackAutoHeightFeedback(undefined, 200, 224, { contentRevision: 0, width: 375 });
    const second = trackAutoHeightFeedback(first.feedback, 224, 248, { contentRevision: 0, width: 350 });
    const third = trackAutoHeightFeedback(second.feedback, 248, 272, { contentRevision: 0, width: 325 });

    expect(third.loopDetected).toBe(false);
    expect(third.feedback?.steps).toBe(0);
  });

  it('does not join equal growth steps from different content revisions', () => {
    const first = trackAutoHeightFeedback(undefined, 200, 224, { contentRevision: 1, width: 375 });
    const second = trackAutoHeightFeedback(first.feedback, 224, 248, { contentRevision: 2, width: 375 });
    const third = trackAutoHeightFeedback(second.feedback, 248, 272, { contentRevision: 3, width: 375 });

    expect(third.loopDetected).toBe(false);
    expect(third.feedback?.steps).toBe(0);
  });
});
