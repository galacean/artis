import { DEFAULT_CONNECT_APP_URL } from '../../../../connect/src/defaults';
import { connectTag } from '../../../shared/connect-distribution';

/** The command must never contain a project query, a pairing ticket or a resource token. */
export function connectLaunchCommand(pageURL: string, tag?: string): string {
  const page = new URL('.', pageURL);
  const channel = connectTag(tag);
  const suffix = channel && channel !== 'latest' ? `@${channel}` : '';
  const executable = channel ? `npx @galacean/artis-connect${suffix}` : 'pnpm app:connect';
  const appURL = page.origin + page.pathname;

  // Source builds always show the target. Published builds can use the CLI default.
  if (channel && appURL === DEFAULT_CONNECT_APP_URL) { return executable; }

  // The displayed URL is pasted into a shell. Escape punctuation in unusual deployment paths.
  const argument = /^[a-zA-Z0-9:/._%~-]+$/.test(appURL) ? appURL : `'${appURL.replaceAll("'", '%27')}'`;

  return `${executable} --app-url ${argument}`;
}
