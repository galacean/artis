import { getBanner, getPlugins } from '../../scripts/rollup-config-helper'
import pkg from './package.json'

const banner = getBanner(pkg)
const dependencies = [
  '@galacean/design-system',
  '@ant-design/icons',
  'antd',
  'react',
  'react-dom',
]
const external = (id) => dependencies.some((name) => id === name || id.startsWith(`${name}/`))
const plugins = getPlugins(pkg)

export default () => {
  return [
    {
      input: 'src/index.ts',
      external,
      output: [{
        file: pkg.module,
        format: 'es',
        banner,
        sourcemap: true,
      }, {
        file: pkg.main,
        format: 'cjs',
        banner,
        sourcemap: true,
      }],
      plugins,
    },
  ]
}
