import { fileURLToPath } from 'node:url';
import { webConfig } from '../../scripts/service-config.mjs';
import { connectTag } from '../../apps/web/shared/connect-distribution.ts';

export const connectCLI = fileURLToPath(new URL('../../apps/connect/bin/artis-connect.mjs', import.meta.url));

export function expectedConnectExecutable() {
  const tag = connectTag(process.env.ARTIS_CONNECT_TAG);
  return tag ? `npx @galacean/artis-connect@${tag}` : 'pnpm app:connect';
}

export function option(name) {
  const index = process.argv.indexOf('--' + name);
  return index < 0 ? undefined : process.argv[index + 1];
}

export function appURL() {
  return option('app-url') ?? option('web') ?? webConfig().connectAppURL;
}
