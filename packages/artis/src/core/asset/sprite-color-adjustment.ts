import { normalizeSpriteColorAdjustment } from '../types';
import type { SpriteColorAdjustment } from '../types';
import { enrichResourceError } from './resource-error';

/**
 * Generate an PNG Base64 image element with the original dimensions and transparency preserved.
 * @param source Image URL, which can be a URL or a Data URL that can be read across domains.
 * @param adjustment The part to be applied uses the default values for the color parameters.
 * @returns Color-adjusted PNG Data URL.
 * @throws When loading an image, reading its pixels, or failing to apply Canvas 2D transformations, reject the Promise.
 */
export async function generateSpriteColorAdjustedBase64 (
  source: string,
  adjustment?: Partial<SpriteColorAdjustment>,
): Promise<string> {
  const normalized = normalizeSpriteColorAdjustment(adjustment);
  const image = await loadImage(source);
  const canvas = document.createElement('canvas');

  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  if (canvas.width <= 0 || canvas.height <= 0) {
    throw new Error(`图片没有有效尺寸。source=${source}`);
  }
  const context = canvas.getContext('2d', { willReadFrequently: true });

  if (!context) {
    throw new Error('当前环境不支持 Canvas 2D 调色。');
  }
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);

  applyAdjustment(pixels.data, normalized);
  context.putImageData(pixels, 0, 0);

  return canvas.toDataURL('image/png');
}

/**
 * @internal
 * Load an image that allows the Canvas to read its pixels, using an anonymous cross-origin mode.
 * @param source Image URL to load
 * @returns Load complete HTML image element
 * @throws When loading fails, reject the Promise, and provide the error information of the available resources.
 */
function loadImage (source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();

    image.crossOrigin = 'anonymous';
    image.onload = () => {
      resolve(image);
    };
    image.onerror = () => {
      void enrichResourceError(
        new Error(`图片加载失败，无法生成调色贴图。source=${source}`),
        source,
        { resourceUrl: source },
      ).then(reject);
    };
    image.src = source;
  });
}

/**
 * @internal
 * Adjust RGBA pixel hue, saturation, brightness, and contrast in place while preserving alpha.
 * @param data The RGBA pixel array read from the canvas.
 * @param adjustment The fully normalized complete color correction parameter
 */
export function applyAdjustment (data: Uint8ClampedArray, adjustment: SpriteColorAdjustment): void {
  const hue = adjustment.hue / 360;
  const saturation = adjustment.saturation / 100;
  const brightness = adjustment.brightness / 100;
  const contrast = (adjustment.contrast + 100) / 100;
  const contrastOffset = 128 * (1 - contrast);

  for (let index = 0; index < data.length; index += 4) {
    const [h, s, l] = rgbToHsl(data[index] / 255, data[index + 1] / 255, data[index + 2] / 255);
    const adjustedHue = (h + hue + 1) % 1;
    const adjustedSaturation = Math.min(1, Math.max(0, s + saturation * (saturation >= 0 ? 1 - s : 1)));
    const adjustedLightness = Math.min(1, Math.max(0, l + brightness * (brightness >= 0 ? 1 - l : 1)));
    const [red, green, blue] = hslToRgb(adjustedHue, adjustedSaturation, adjustedLightness);

    data[index] = clampByte((red * 255) * contrast + contrastOffset);
    data[index + 1] = clampByte((green * 255) * contrast + contrastOffset);
    data[index + 2] = clampByte((blue * 255) * contrast + contrastOffset);
  }
}

/**
 * @internal
 * Convert the color components to integers and limit them to the range 0 to 255.
 * @param value The array of pixels to be written has the color components.
 * @returns Writable integer components for RGBA byte arrays.
 */
function clampByte (value: number): number {
  return Math.min(255, Math.max(0, Math.round(value)));
}

/**
 * @internal
 * Convert RGB to HSL, with input and output components ranging from 0 to 1.
 * @param red Red component
 * @param green Green component
 * @param blue Blue component
 * @returns Normalized hue, saturation, and brightness components, in that order
 */
function rgbToHsl (red: number, green: number, blue: number): [number, number, number] {
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;

  if (max === min) {
    return [0, 0, lightness];
  }
  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue = 0;

  switch (max) {
    case red:
      hue = (green - blue) / delta + (green < blue ? 6 : 0);

      break;
    case green:
      hue = (blue - red) / delta + 2;

      break;
    default:
      hue = (red - green) / delta + 4;
  }

  return [hue / 6, saturation, lightness];
}

/**
 * @internal
 * Convert HSL to RGB, with input and output components ranging from 0 to 1.
 * @param hue The normalized position of hue on the color wheel.
 * @param saturation Saturation
 * @param lightness Brightness
 * @returns "Normalize the red, green, and blue components in sequence."
 */
function hslToRgb (hue: number, saturation: number, lightness: number): [number, number, number] {
  if (saturation === 0) {
    return [lightness, lightness, lightness];
  }
  const q = lightness < 0.5 ? lightness * (1 + saturation) : lightness + saturation - lightness * saturation;
  const p = 2 * lightness - q;
  /**
   * @internal
   * Interpolate a single RGB component across color-wheel segments.
   * @param t The position of the current color channel relative to hue, wrapping around if out of bounds.
   * @returns Normalize the components of the current color channel.
   */
  const hueToRgb = (t: number): number => {
    let value = t;

    if (value < 0) {
      value += 1;
    }
    if (value > 1) {
      value -= 1;
    }
    if (value < 1 / 6) {
      return p + (q - p) * 6 * value;
    }
    if (value < 1 / 2) {
      return q;
    }
    if (value < 2 / 3) {
      return p + (q - p) * (2 / 3 - value) * 6;
    }

    return p;
  };

  return [hueToRgb(hue + 1 / 3), hueToRgb(hue), hueToRgb(hue - 1 / 3)];
}
