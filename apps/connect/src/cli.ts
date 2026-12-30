import { parseArgs } from 'node:util';
import { spawn } from 'node:child_process';
import { connectURL } from '@galacean/artis-app-protocol';
import { DEFAULT_CONNECT_APP_URL } from './defaults.js';
import { startupFailure, terminalRecovery } from './recovery.js';
import { CONNECTOR_VERSION, launchConnector } from './launcher.js';

const help = `artis-connect ${CONNECTOR_VERSION}

Connect the Artis web app to your local App Service and AI agents.

Usage
  From the Artis repository root after installing dependencies
  pnpm app:connect --app-url <url>

  With a published npm release
  npx @galacean/artis-connect
  npx @galacean/artis-connect --app-url <url>

Options
  --app-url <url>   App URL (default: ${DEFAULT_CONNECT_APP_URL})
  --data-dir <dir>  Choose where to store project data
  --port <number>   Local service port (default: automatic)
  --no-open         Print the pairing link without opening a browser
  --json            Print startup events as JSON
  -h, --help        Show this help
  -v, --version     Show the CLI version

Install Node.js 24 or later and sign in to at least one supported agent.
Project data is stored outside the npm/npx cache by default.
Keep this terminal open. Press Ctrl+C to stop the service started here.
Your saved projects will remain available.
If Connect recognizes pre-release data, confirm the backup in an interactive
terminal. Press Enter to cancel. The --json mode never confirms a backup.
`;

async function openBrowser(url: string): Promise<void> {
  const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'rundll32.exe' : 'xdg-open';
  const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url];

  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'ignore', detached: true });

    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

export async function runCLI(args: string[]): Promise<void> {
  let closing = false;
  let json = false;
  let close: (() => Promise<void>) | undefined;
  const probe = new AbortController();

  try {
    const { values } = parseArgs({ args, options: {
      'app-url': { type: 'string', default: DEFAULT_CONNECT_APP_URL },
      'data-dir': { type: 'string' }, port: { type: 'string' },
      'no-open': { type: 'boolean', default: false }, json: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
    } });

    json = values.json;
    if (values.help === true) {
      console.info(help);

      return;
    }
    if (values.version === true) {
      console.info(CONNECTOR_VERSION);

      return;
    }
    const port = values.port === undefined ? 0 : Number(values.port);

    if (!Number.isInteger(port) || port < 0 || port > 65535) { throw new Error('--port must be an integer between 0 and 65535.'); }
    const service = await launchConnector({ appURL: values['app-url'], dataDirectory: values['data-dir'], port, recovery: terminalRecovery(json) });

    close = service.close;
    const stop = (): void => {
      if (closing) { return; }
      closing = true;
      probe.abort();
      void service.close().then(() => { process.exitCode = 0; }).catch(error => { console.error(error); process.exitCode = 1; });
    };

    if (!service.reused) { process.once('SIGINT', stop); process.once('SIGTERM', stop); }
    if (values.json) {
      console.info(JSON.stringify({ event: 'ready', version: CONNECTOR_VERSION, serviceURL: service.serviceURL, launchURL: service.launchURL, instanceId: service.instance.instanceId, dataDirectory: service.dataDirectory, reused: service.reused }));
    } else {
      console.info(`${service.reused ? 'Reusing' : 'Started'} the local Artis service at ${service.serviceURL}`);
      console.info(`Project data directory: ${service.dataDirectory}`);
      console.info(`Pairing link: ${service.launchURL}`);
      console.info(service.reused ? 'The original terminal still controls the service.' : 'Keep this terminal open. Press Ctrl+C to stop the service. Your saved projects will remain available.');
    }
    if (!values['no-open']) {
      try { await openBrowser(service.launchURL); } catch { console.error('Could not open the browser. Open the pairing link above manually.'); }
    }
    void fetch(connectURL(service.serviceURL, 'runtimes'), {
      headers: { authorization: `Bearer ${service.instance.controlToken}` }, signal: AbortSignal.any([probe.signal, AbortSignal.timeout(15000)]),
    }).then(async response => {
      if (!response.ok || values.json) { return; }
      const body = await response.json() as { runtimes: { displayName: string; available: boolean }[] };
      const names = body.runtimes.filter(runtime => runtime.available).map(runtime => runtime.displayName);

      console.info(names.length ? `Detected runtimes: ${names.join(', ')}. Artis checks account access when you run a task.` : 'No runtimes found. Install a supported agent, sign in, then check again in the App settings.');
    }).catch(() => { if (!values.json && !closing) { console.error('Runtime detection did not finish. Try again in the App settings.'); } });
  } catch (error) {
    const failure = startupFailure(error);

    console.error(json ? JSON.stringify({ event: 'error', ...failure }) : failure.message);
    await close?.();
    process.exitCode = 1;
  }
}
