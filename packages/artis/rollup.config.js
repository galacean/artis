import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { getBanner, getPlugins } from '../../scripts/rollup-config-helper';
import pkg from './package.json';

// Corresponding to the official UMD global name: Main package is ge, plugin package is ge.<CamelCase>Plugin.
const globals = {
  '@galacean/effects': 'ge',
  '@galacean/effects-plugin-editor-gizmo': 'ge.editorGizmoPlugin',
  '@galacean/effects-plugin-ffd': 'ge.ffdPlugin',
  // The plugin's mounting name and other plugins are not consistent.
  '@galacean/effects-plugin-gui': 'ge.gui',
  '@galacean/effects-plugin-model': 'ge.modelPlugin',
  '@galacean/effects-plugin-multimedia': 'ge.multimediaPlugin',
  '@galacean/effects-plugin-rich-text': 'ge.richTextPlugin',
  '@galacean/effects-plugin-spine': 'ge.spinePlugin',
  // Keep the stats plugin external and load it lazily with runtime import(); its top-level document.body reference prevents static bundling into Node-compatible output.
  '@galacean/effects-plugin-stats': 'ge.statsPlugin',
};
const external = Object.keys(globals);
const banner = getBanner(pkg);
// Vite's ?raw imports are also used in the SDK's standalone Rollup builds.
const rawCaptureAssets = {
  name: 'artis-capture-assets',
  async resolveId (id) {
    if (!id.endsWith('?raw')) return null;
    const { captureAssets } = await import(pathToFileURL(resolve('capture/assets.mjs')).href);

    if (id === '@zumer/snapdom?raw') return captureAssets.renderer + '?raw';
    if (id.endsWith('/capture/bridge.js?raw')) return captureAssets.bridge + '?raw';
    return null;
  },
  load (id) {
    if (!id.endsWith('?raw')) return null;
    const file = id.slice(0, -4);

    this.addWatchFile(file);
    return { code: 'export default ' + JSON.stringify(readFileSync(file, 'utf8')), moduleSideEffects: false };
  },
};
const plugins = [rawCaptureAssets, ...getPlugins(pkg)];

export default () => {
  return [
    {
      input: 'src/index.ts',
      output: [{
        dir: 'dist',
        entryFileNames: 'index.mjs',
        format: 'es',
        // Load the sandbox capture code on the first isolated card screenshot.
        chunkFileNames: 'capture/[name]-[hash].mjs',
        banner,
        sourcemap: true,
      }, {
        file: pkg.main,
        format: 'cjs',
        inlineDynamicImports: true,
        banner,
        sourcemap: true,
      }],
      external,
      plugins,
    }, {
      input: 'src/index.ts',
      output: {
        file: pkg.browser,
        format: 'umd',
        inlineDynamicImports: true,
        name: 'artis',
        banner,
        sourcemap: true,
        globals,
      },
      external,
      plugins: [rawCaptureAssets, ...getPlugins(pkg, { min: true })],
    },
  ];
};
