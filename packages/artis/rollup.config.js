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
const plugins = getPlugins(pkg);

export default () => {
  return [
    {
      input: 'src/index.ts',
      output: [{
        file: pkg.module,
        format: 'es',
        // Store dynamic imports in a single published ESM artifact.
        inlineDynamicImports: true,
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
        name: 'artis',
        banner,
        sourcemap: true,
        globals,
      },
      external,
      plugins: getPlugins(pkg, { min: true }),
    },
  ];
};
