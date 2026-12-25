import { connectTag } from '../../../shared/connect-distribution';

/** The command must never contain a project query, a pairing ticket or a resource token. */
export function connectLaunchCommand(pageURL: string, tag?: string): string {
  const page = new URL('.', pageURL);
  const channel = connectTag(tag);
  const executable = channel ? `npx @galacean/artis-connect@${channel}` : 'pnpm app:connect';
  const appURL = page.origin + page.pathname;

  // The displayed URL is pasted into a shell. Escape punctuation in unusual deployment paths.
  const argument = /^[a-zA-Z0-9:/._%~-]+$/.test(appURL) ? appURL : `'${appURL.replaceAll("'", '%27')}'`;

  return `${executable} --app-url ${argument}`;
}
