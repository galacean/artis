import commonjs from '@rollup/plugin-commonjs';
import resolve from '@rollup/plugin-node-resolve';
import replace from '@rollup/plugin-replace';
import { wasm } from '@rollup/plugin-wasm';
import { swc, defineRollupSwcOption, minify } from 'rollup-plugin-swc3';
import { resolve as resolvePath } from 'node:path';

export function getPlugins (pkg, options = {}) {
  const { min = false, target, swcExclude = [], useWasm = false } = options;
  const defines = {
    __VERSION__: JSON.stringify(pkg.version),
    __DEBUG__: false,
  };
  const plugins = [
    replace({
      preventAssignment: true,
      values: defines,
    }),
    getSWCPlugin(target === undefined ? {} : { target }, swcExclude),
    resolve(),
    commonjs(),
  ];

  if (useWasm) {
    plugins.unshift(wasm({
      targetEnv: 'auto-inline', // auto-inline
    }));
  }

  if (min) {
    plugins.push(minify({
      sourceMap: true,
      // minify removes all comments by default; 'some' retains only /*! and @license/@preserve comments.
      format: { comments: 'some' },
    }));
  }

  return plugins;
}

export { wasm };

function getSWCPlugin (
  jscOptions = {},
  exclude = [],
) {
  const jsc = {
    loose: false,
    externalHelpers: true,
    target: 'ES2020',
    ...jscOptions,
  }
  const options = {
    // Share declaration-build configuration with the current package, preserving workspace imports for Rollup external matching.
    tsconfig: resolvePath('tsconfig.build.json'),
    exclude,
    jsc,
    sourceMaps: true,
    // Explicitly disable compression/mangling to retain readable variable names and line breaks for debugging dist output.
    // (rollup-plugin-swc3 does not minify by default; declare it explicitly to guard against default changes or accidental enabling.)
    minify: false,
  };

  return swc(
    defineRollupSwcOption(options),
  );
}

export function getBanner (pkg) {
  return `/*!
 * Name: ${pkg.name}
 * Description: ${pkg.description}
 * Author: ${pkg.author}
 * Contributors: ${pkg.contributors.map(c => c.name).join(',')}
 * Version: v${pkg.version}
 */
`;
}
