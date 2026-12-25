/** The color parameters for the image element. All values are 0 to represent the original effect. */
export type SpriteColorAdjustment = {
  /** Saturation adjustment value. */
  hue: number;
  /** Saturation adjustment value. */
  saturation: number;
  /** Brightness adjustment value. */
  brightness: number;
  /** Contrast adjustment value. */
  contrast: number;
}

/** allow only partial color parameters to be modified. */
export type SpriteColorAdjustmentPatch = Partial<SpriteColorAdjustment>

/** Default value for image tinting. */
export const DEFAULT_SPRITE_COLOR_ADJUSTMENT: SpriteColorAdjustment = {
  hue: 0,
  saturation: 0,
  brightness: 0,
  contrast: 0,
};

/** Normalize color-adjustment parameters so invalid values cannot enter image processing. @param value Partial parameters to normalize; missing/invalid components default to 0
 * @returns Normalized complete color parameter.
 */
export function normalizeSpriteColorAdjustment (value?: Partial<SpriteColorAdjustment> | null): SpriteColorAdjustment {
  /** Limit the finite value to a closed interval. @param input The original value, handling non-finite numbers as 0. @param min The minimum allowed value. @param max The maximum allowed value. */
  const clamp = (input: unknown, min: number, max: number): number => {
    const number = typeof input === 'number' && Number.isFinite(input) ? input : 0;

    return Math.min(max, Math.max(min, number));
  };

  return {
    hue: clamp(value?.hue, -180, 180),
    saturation: clamp(value?.saturation, -100, 100),
    brightness: clamp(value?.brightness, -100, 100),
    contrast: clamp(value?.contrast, -100, 100),
  };
}

/** Check if the color parameter is the initial value. @param value The part of the parameter normalized to all be 0.
 * @returns Check if the color parameters are equal to the default values.
 */
export function isDefaultSpriteColorAdjustment (value?: Partial<SpriteColorAdjustment> | null): boolean {
  const normalized = normalizeSpriteColorAdjustment(value);

  return normalized.hue === 0 && normalized.saturation === 0 && normalized.brightness === 0 && normalized.contrast === 0;
}
