import { fileURLToPath } from 'node:url';
import { webConfig } from '../../scripts/service-config.mjs';
import { DEFAULT_CONNECT_APP_URL } from '../../apps/connect/src/defaults.ts';
import { connectTag } from '../../apps/web/shared/connect-distribution.ts';

export const connectCLI = fileURLToPath(new URL('../../apps/connect/bin/artis-connect.mjs', import.meta.url));

export function expectedConnectCommand(url) {
  const tag = connectTag(process.env.ARTIS_CONNECT_TAG);

  const target = new URL('.', url).href;

  if (!tag) return 'pnpm app:connect --app-url ' + target;
  const executable = tag === 'latest' ? 'npx @galacean/artis-connect' : `npx @galacean/artis-connect@${tag}`;
  return target === DEFAULT_CONNECT_APP_URL ? executable : executable + ' --app-url ' + target;
}

export function option(name) {
  const index = process.argv.indexOf('--' + name);
  return index < 0 ? undefined : process.argv[index + 1];
}

export function appURL() {
  return option('app-url') ?? option('web') ?? webConfig().connectAppURL;
}
