import { parseArgs } from 'node:util';
import { preview } from 'vite';
import { defaultPagesURL, pagesLayout } from './build-pages.mjs';
import { LOOPBACK, servicePort } from '../packages/app-protocol/src/service-address.ts';

const { values } = parseArgs({
  args: process.argv.slice(2).filter(value => value !== '--'),
  options: { url: { type: 'string', default: defaultPagesURL }, port: { type: 'string' } },
});
const server = await preview({
  configFile: false,
  base: pagesLayout(values.url).base,
  build: { outDir: '.pages' },
  preview: { host: LOOPBACK, port: servicePort(values.port, 4173, '--port'), strictPort: true },
});
server.printUrls();
