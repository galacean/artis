import { AssetManager, CommandService, HistoryManager, PluginSystem, Renderer, UserPreferencesManager } from '../core';
import type { BaseStore } from '../core';
import { CommandTraceBuffer } from '../features/diagnostics';
import type { ArtisOptions } from './types';

/**
 * @internal
 * Create a foundational service that consumes the same state as both commands and renderers.
 * @param container Canvas container
 * @param options Instance configuration
 * @param store Data warehouse provided by the specific editor.
 * @returns Create Instance Result
 */
export function createEditorInfrastructure (container: HTMLElement, options: ArtisOptions, store: BaseStore) {
  const userPreferences = new UserPreferencesManager(options.preferences);
  const pluginSystem = new PluginSystem();
  const assetManager = new AssetManager(options.resourceResolver);

  // 3. The command service that assembles shared historical stacks.
  const historyManager = new HistoryManager(
    options.maxHistoryLength ?? 100,
    options.enableHistory ?? true,
  );
  const commandService = new CommandService(historyManager);
  // The diagnostic trajectory is subscribed to after the CommandService is created and before the first public command becomes executable.
  // Ensure that all actions performed before enabling monitoring are recorded; continue until the instance is disposed.
  const commandTraceBuffer = new CommandTraceBuffer();

  commandTraceBuffer.attach(commandService);

  // 4. First, create a renderer to be used by subsequent gesture layers for obtaining the Player engine.
  const renderer = new Renderer(container, {
    background: options.background,
    pagePreferences: userPreferences.page,
    pixelRatio: window.devicePixelRatio,
    // After editing, the playing policy of the `playing` strategy is simplified to `Renderer` (Artis defaults to `true`, and SceneArtis merges `options` to `false`).
    editGotoPlaying: options.editGotoPlaying ?? true,
  });

  return { userPreferences, store, pluginSystem, assetManager, historyManager, commandService, commandTraceBuffer, renderer };
}
