import { getBanner, getPlugins } from '../../scripts/rollup-config-helper';
import pkg from './package.json';

const banner = getBanner(pkg);
// Preserve parser runtimes: inline parse5 loses recovery paths; inline PostCSS ESM self-resolves.
const external = ['parse5', 'postcss'];
const plugins = getPlugins(pkg, {
  swcExclude: ['**/node_modules/design-md-linter/dist/**'],
});

const entries = [
  {
    input: 'src/html-quality.ts',
    module: 'dist/html-quality.mjs',
    main: 'dist/html-quality.js',
  },
  {
    input: 'src/element-editor.ts',
    module: 'dist/element-editor.mjs',
    main: 'dist/element-editor.js',
  },
  {
    input: 'src/index.ts',
    module: pkg.module,
    main: pkg.main,
  },
  {
    input: 'src/generator/index.ts',
    module: 'dist/generator/index.mjs',
    main: 'dist/generator/index.js',
  },
  {
    input: 'src/fonts/index.ts',
    module: 'dist/fonts/index.mjs',
    main: 'dist/fonts/index.js',
  },
  {
    input: 'src/html-stream-document.ts',
    module: 'dist/html-stream-document.mjs',
    main: 'dist/html-stream-document.js',
  },
  {
    input: 'src/html-element-patch.ts',
    module: 'dist/html-element-patch.mjs',
    main: 'dist/html-element-patch.js',
  },
  {
    input: 'src/html-style-authoring.ts',
    module: 'dist/html-style-authoring.mjs',
    main: 'dist/html-style-authoring.js',
  },
];

export default () => {
  return entries.map(entry => ({
    input: entry.input,
    external,
    output: [{
      file: entry.module,
      format: 'es',
      banner,
      sourcemap: true,
    }, {
      file: entry.main,
      format: 'cjs',
      banner,
      sourcemap: true,
    }],
    plugins,
  }));
};
