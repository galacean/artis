/** Control the image to scale and crop within the target box. */
export type PPTImageFitMode = 'fill' | 'contain' | 'cover';

/** The selected alignment of the image within the target box. */
export const PPT_IMAGE_POSITION_OPTIONS = [
  { label: '左上', value: 'xMinYMin' },
  { label: '上方', value: 'xMidYMin' },
  { label: '右上', value: 'xMaxYMin' },
  { label: '左侧', value: 'xMinYMid' },
  { label: '居中', value: 'xMidYMid' },
  { label: '右侧', value: 'xMaxYMid' },
  { label: '左下', value: 'xMinYMax' },
  { label: '下方', value: 'xMidYMax' },
  { label: '右下', value: 'xMaxYMax' },
] as const;

/** The alignment of the image within the target box. */
export type PPTImagePosition = (typeof PPT_IMAGE_POSITION_OPTIONS)[number]['value'];

/** Parse the scaling mode and alignment position from the SVG image's adaptation settings. */
export function parsePPTImageFit(value: unknown):
  | {
      mode: PPTImageFitMode;
      position: PPTImagePosition;
    }
  | undefined {
  const text = typeof value === 'string' ? value.trim() : '';

  if (!text) {
    return { mode: 'contain', position: 'xMidYMid' };
  }
  if (text === 'none') {
    return { mode: 'fill', position: 'xMidYMid' };
  }
  const match = /^(x(?:Min|Mid|Max)Y(?:Min|Mid|Max))(?:\s+(meet|slice))?$/.exec(text);

  if (!match) {
    return undefined;
  }

  return {
    mode: match[2] === 'slice' ? 'cover' : 'contain',
    position: match[1] as PPTImagePosition,
  };
}

/** Convert the image scaling and alignment settings to an SVG-compatible representation. */
export function formatPPTImageFit(value: { mode: PPTImageFitMode; position: PPTImagePosition }): string {
  return value.mode === 'fill' ? 'none' : `${value.position} ${value.mode === 'cover' ? 'slice' : 'meet'}`;
}
