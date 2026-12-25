import { IOPlugin } from '../../core';
import type { ArtisItem } from '../../core';
import type { WiringContext } from './wiring-context';

/**
 * @internal
 * Register and activate the built-in plugin (currently IOPlugin).
 * @param ctx The wiring context provides the plugin system and activation services required.
 */
export function setupPlugins (ctx: WiringContext): Promise<void> {
  const ioPlugin = new IOPlugin();

  ctx.plugins.registerPlugin(ioPlugin);
  const activation = ctx.plugins.activatePlugin(ioPlugin.id, {
    store: ctx.store,
    serializeCustomItem: (item: ArtisItem) => ctx.item.serializeCustomItem(item),
    assetManager: ctx.assets,
    renderer: ctx.renderer,
    viewService: ctx.view,
    interactionService: ctx.interaction,
  });

  // Await the activation transaction to avoid races between run and plugin assembly; retain registrations for retry on failure while core capabilities continue with reduced functionality.
  return activation.catch((error: unknown) => {
    console.error(`[Artis] 内置插件 '${ioPlugin.id}' 激活失败，已降级运行。`, error);
    try {
      ctx.emit('artis.warning', {
        code: 'plugin-activation-failed',
        message: `内置插件 '${ioPlugin.id}' 激活失败，相关扩展能力暂不可用。`,
        params: {
          pluginId: ioPlugin.id,
          reason: error instanceof Error ? error.message : String(error),
        },
        result: { active: false, degraded: true },
        timestamp: Date.now(),
      });
    } catch (reportError) {
      console.error(`[Artis] 内置插件 '${ioPlugin.id}' 激活失败 warning 上报异常。`, reportError);
    }
  });
}
