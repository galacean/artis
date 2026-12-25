import { copyFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const distDirectory = new URL('../dist/', import.meta.url)

mkdirSync(fileURLToPath(distDirectory), { recursive: true })
copyFileSync(
  new URL('../node_modules/design-md-linter/dist/LICENSE.google-design-md', import.meta.url),
  new URL('LICENSE.google-design-md', distDirectory),
)
