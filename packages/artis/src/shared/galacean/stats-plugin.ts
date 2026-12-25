/**
 * Run-time dynamic loading @galacean/effects-plugin-stats.
 *
 * - The stats plugin differs from other Galacean plugins, which typically only access the DOM during specific functionality calls, whereas the stats plugin's source code accesses the DOM in the module itself.
 *   Initialize `container: document.body` (default mount point for panels); static in Node/SSR environment.
 *   import throws ReferenceError directly. Artis publishes CJS, ESM, and UMD builds, so it cannot
 *   include the stats plugin in the normal static Galacean facade; load it only at browser runtime after Player is ready.
 * - UMD plugins are supplied by the host through `ge.statsPlugin`; prefer this global so browsers do not
 *   Parse the import specifier for a bare module. Attempt dynamic import() in an ESM/CJS or browser environment with installed plugins.
 * - If the plugin is missing, Artis should continue to use its main flow, dropping to "plugin unavailable" instead of failing due to the optional nature of the plugin.
 *   The FPS/GPU collection capabilities are causing the SDK to fail to load.
 * - The plugin sub-path is not open for export, and the consumption type is declared by the consumer according to the minimum structure.
 *
 * @returns Return `undefined` when the plugin namespace is not defined in a non-browser environment, when a module is missing, or when an initialization error occurs at the top level.
 *          The caller should degrade gracefully by "plugin unavailable" without any data forgery.
 */
export async function loadGalaceanStatsPlugin (): Promise<typeof import('@galacean/effects-plugin-stats') | undefined> {
  // UMD hosts usually provide the external plugin through ge.statsPlugin; prefer the global,
  // Prevent browsers from trying to resolve bare module specifiers.
  try {
    const globalPlugin = (globalThis as { ge?: { statsPlugin?: typeof import('@galacean/effects-plugin-stats') } }).ge?.statsPlugin;

    if (globalPlugin) {
      return globalPlugin;
    }
  } catch {
    // Continue to use dynamic imports in non-browser or restricted globalThis environments.
  }
  try {
    return await import('@galacean/effects-plugin-stats');
  } catch {
    return undefined;
  }
}
