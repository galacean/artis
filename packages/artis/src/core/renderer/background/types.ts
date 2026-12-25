/**
 * @internal
 * Background type default configuration.
 */
export type BackgroundPreset = {
  color?: string;
  image?: string;
  repeat?: string;
  position?: string;
  size?: string;
}

/**
 * @internal
 * Background grid configuration.
 */
export type BackgroundGridConfig = {
  baseSize: number;
  zoomCycle: number;
  minSize: number;
}
