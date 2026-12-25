import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { buildHtmlPrototypePatchRuntimeSource } from '../dist/index.mjs'

const outputUrl = new URL('../dist/html-stream-runtime.js', import.meta.url)
const banner = '/*! @galacean/design-system-ui HTML stream runtime */\n'

await writeFile(
  fileURLToPath(outputUrl),
  `${banner}${buildHtmlPrototypePatchRuntimeSource().trim()}\n`,
  'utf8',
)
