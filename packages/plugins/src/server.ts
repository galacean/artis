import type { ServerPlugin } from '@galacean/artis-app-server/plugin';
import { mediaGenerationPlugin } from './media-generation/server/index.js';
import { uiDesignPlugin } from './ui-design/server/index.js';
import { slidesPlugin } from './slides/server.js';

/** Create UI design, slideshow, and media generation service plugins that accept the `plugins` option. */
export function createOfficialServerPlugins(): ServerPlugin[] {
  return [uiDesignPlugin, slidesPlugin, mediaGenerationPlugin];
}
