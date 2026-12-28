// Node hosts can copy these SDK-owned assets without importing the canvas
// player or installing a separate version of its DOM renderer.
import { fileURLToPath } from 'node:url';

export const captureAssets = {
  bridge: fileURLToPath(new URL('./bridge.js', import.meta.url)),
  renderer: fileURLToPath(import.meta.resolve('@zumer/snapdom')),
};
