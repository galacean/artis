import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

// Distribution builds include the standalone SDK assets. Source tests run
// directly from the workspace and do not need a built SDK or server.
const assets = import.meta.url.endsWith('.ts')
  ? (await import('@galacean/artis/capture')).captureAssets
  : {
    bridge: fileURLToPath(new URL('../capture/bridge.js', import.meta.url)),
    renderer: fileURLToPath(new URL('../capture/renderer.mjs', import.meta.url)),
  };

export const captureBridge = `<script>${readFileSync(assets.bridge, 'utf8')}</script>`;
export const captureRenderer: string = assets.renderer;
