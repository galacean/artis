import { getBanner, getPlugins } from '../../scripts/rollup-config-helper';
import pkg from './package.json';

// Keep the player and side-effect imports in the consumer's module graph.
// Bundling another Effects instance would split the plugin registry.
const external = Object.keys(pkg.dependencies);

export default {
  input: 'src/index.ts',
  external,
  output: [
    { file: pkg.module, format: 'es', banner: getBanner(pkg), sourcemap: true },
    { file: pkg.main, format: 'cjs', banner: getBanner(pkg), sourcemap: true },
  ],
  plugins: getPlugins(pkg),
};
