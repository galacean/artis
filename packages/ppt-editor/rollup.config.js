import { getPlugins } from '../../scripts/rollup-config-helper'
import pkg from './package.json'

const dependencies = ['react', 'react-dom', 'antd', '@galacean/design-system', '@galacean/design-system-ui', 'svgpath']
const external = (id) => dependencies.some((name) => id === name || id.startsWith(`${name}/`))
export default {
  input: 'src/index.ts',
  external,
  output: [
    { file: pkg.module, format: 'es', sourcemap: true },
    { file: pkg.main, format: 'cjs', sourcemap: true },
  ],
  plugins: getPlugins(pkg),
}
