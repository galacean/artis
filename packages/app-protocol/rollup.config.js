import { getBanner, getPlugins } from '../../scripts/rollup-config-helper'
import pkg from './package.json'

const external = ['@galacean/artis-agent-sdk/protocol', 'valibot', '@valibot/to-json-schema', 'yjs']

export default {
  input: 'src/index.ts',
  external,
  output: [{
    file: pkg.module,
    format: 'es',
    banner: getBanner(pkg),
    sourcemap: true,
  }, {
    file: pkg.main,
    format: 'cjs',
    banner: getBanner(pkg),
    sourcemap: true,
  }],
  plugins: getPlugins(pkg),
}
