import { getBanner, getPlugins } from '../../scripts/rollup-config-helper'
import pkg from './package.json'

const banner = getBanner(pkg)
const external = ['valibot']
const plugins = getPlugins(pkg)

function createConfig (input, esmFile, cjsFile) {
  return {
    input,
    external,
    output: [{
      file: esmFile,
      format: 'es',
      banner,
      sourcemap: true,
    }, {
      file: cjsFile,
      format: 'cjs',
      banner,
      sourcemap: true,
    }],
    plugins,
  }
}

export default () => [
  createConfig('src/index.ts', pkg.module, pkg.main),
  createConfig('src/protocol/index.ts', 'dist/protocol/index.mjs', 'dist/protocol/index.cjs'),
  createConfig('src/bridge/index.ts', 'dist/bridge/index.mjs', 'dist/bridge/index.cjs'),
]
