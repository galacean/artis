const AUTO_HEIGHT_MAX_MULTIPLIER = 32;
const AUTO_HEIGHT_FEEDBACK_STEP_LIMIT = 2;
const AUTO_HEIGHT_EPSILON = 0.5;
const AUTO_HEIGHT_FEEDBACK_RATIO_EPSILON = 0.005;

/**
 * @internal
 * Detect the internal loop state of the HTML card's automatic height feedback.
 */
export type AutoHeightFeedback = {
  contentRevision?: number;
  growthRatio: number;
  nextHeight: number;
  offset: number;
  steps: number;
  width?: number;
}

/**
 * @internal
 * HTML card automatically measures the content version and layout width.
 */
export type AutoHeightLayoutIdentity = {
  contentRevision: number;
  width: number;
}

/**
 * Adjust the card height so that the visual top does not move when the card is scaled, only moving the center point along the Y axis.
 * @param options Old/new heights, current position, and vertical zoom; treat nonfinite zoom as 1
 * @returns Top-anchor centered position in 2D space
 */
export function resolveTopAnchoredCardPosition ({
  nextHeight,
  position,
  previousHeight,
  scaleY,
}: {
  nextHeight: number;
  position: [number, number];
  previousHeight: number;
  scaleY: number;
}): [number, number] {
  const normalizedScaleY = Number.isFinite(scaleY) ? scaleY : 1;

  return [
    position[0],
    position[1] + (nextHeight - previousHeight) * normalizedScaleY / 2,
  ];
}

/**
 * Round the automatic height up to the nearest multiple of the initial height to constrain the overflow document.
 * @param height The measured finite, non-negative natural height.
 * @param initialHeight The positive baseline height before the card enters the auto-height state.
 * @returns Pixel-aligned height within the safety limit
 */
export function clampCardAutoHeight (height: number, initialHeight: number): number {
  return Math.min(Math.ceil(height), initialHeight * AUTO_HEIGHT_MAX_MULTIPLIER);
}

/**
 * Track cycles of feedback where the amplitude or ratio increases continuously, recognizing the loop where document height increases again upon card height increase.
 * @param previous The previous increase feedback; the first measurement is undefined.
 * @param currentHeight The height of the currently applied card.
 * @param nextHeight "Document the new height of the current request."
 * @param layout The content version corresponding to the current measurement matches the layout width.
 * @returns New feedback status and whether the loop threshold is reached.
 * @internal
 */
export function trackAutoHeightFeedback (
  previous: AutoHeightFeedback | undefined,
  currentHeight: number,
  nextHeight: number,
  layout?: AutoHeightLayoutIdentity,
): { feedback?: AutoHeightFeedback; loopDetected: boolean } {
  if (nextHeight <= currentHeight) {
    return { loopDetected: false };
  }

  const offset = nextHeight - currentHeight;
  const growthRatio = nextHeight / currentHeight;
  const sameLayout = previous?.contentRevision === layout?.contentRevision && (
    previous?.width === undefined && layout?.width === undefined ||
    previous?.width !== undefined && layout?.width !== undefined &&
      Math.abs(previous.width - layout.width) <= 1
  );
  const followsPreviousMeasurement = previous !== undefined &&
    sameLayout &&
    Math.abs(previous.nextHeight - currentHeight) <= AUTO_HEIGHT_EPSILON;
  const continuesFixedOffset = followsPreviousMeasurement &&
    Math.abs(previous.offset - offset) <= AUTO_HEIGHT_EPSILON;
  const continuesFixedRatio = followsPreviousMeasurement &&
    growthRatio > 1 + AUTO_HEIGHT_FEEDBACK_RATIO_EPSILON &&
    Math.abs(previous.growthRatio - growthRatio) <= AUTO_HEIGHT_FEEDBACK_RATIO_EPSILON;
  const continues = continuesFixedOffset || continuesFixedRatio;
  const steps = continues ? previous.steps + 1 : 0;
  const feedback = {
    contentRevision: layout?.contentRevision,
    growthRatio,
    nextHeight,
    offset,
    steps,
    width: layout?.width,
  };

  return {
    feedback,
    loopDetected: steps >= AUTO_HEIGHT_FEEDBACK_STEP_LIMIT,
  };
}
