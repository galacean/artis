// @vitest-environment jsdom
import { act, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ConnectGate } from './connect-gate';
import { connectLaunchCommand } from './launch-command';
import { prepareConnectBootstrap } from './bootstrap';
import type { ConnectBootstrap } from './bootstrap';

const mounted: (() => void)[] = [];
const commands = {
  latest: 'npx @galacean/artis-connect',
  alpha: 'npx @galacean/artis-connect@alpha',
  beta: 'npx @galacean/artis-connect@beta',
};
const executable = commands[__ARTIS_CONNECT_TAG__ as keyof typeof commands] ?? 'pnpm app:connect';

afterEach(async () => {
  await act(async () => { mounted.splice(0).forEach(cleanup => cleanup()); });
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  history.replaceState(null, '', '/');
});

it('copies only the App URL and offers manual copy if the browser refuses clipboard access', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubEnv('VITE_ARTIS_CONNECT_REQUIRED', 'true');
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Permission denied'));

  vi.stubGlobal('navigator', { clipboard: { writeText } });
  history.replaceState(null, '', '/artis/app/?project=private#draft');
  const container = document.createElement('div');
  const root = createRoot(container);

  document.body.append(container);
  mounted.push(() => { root.unmount(); container.remove(); });
  await act(async () => { root.render(<ConnectGate bootstrap={prepareConnectBootstrap()} title='Artis'><main>Home</main></ConnectGate>); });
  const button = container.querySelector<HTMLButtonElement>('.connect-terminal button')!;
  const command = `${executable} --app-url ${location.origin}/artis/app/`;

  expect(container.querySelector('main')).toBeNull();
  expect(container.querySelector('.connect-command-label')?.textContent?.includes('仓库根目录')).toBe(!__ARTIS_CONNECT_TAG__);
  expect(container.querySelector('code')?.textContent).toBe(command);
  await act(async () => { button.click(); });
  expect(writeText).toHaveBeenCalledWith(command);
  expect(button.textContent).toBe('已复制');
  await act(async () => { button.click(); });
  expect(container.querySelector('.connect-copy-error')).not.toBeNull();
  expect(window.getSelection()?.toString()).toBe(command);
});

it.each(['localhost:3150', '127.0.0.1:4173', 'my-site.example'])('uses the build channel independently of %s', host => {
  const url = `https://${host}/fork/app/`;

  expect(connectLaunchCommand(url)).toBe(`pnpm app:connect --app-url ${url}`);
  for (const [tag, command] of Object.entries(commands)) {
    expect(connectLaunchCommand(url, tag)).toBe(`${command} --app-url ${url}`);
  }
});

it('rejects unknown channels instead of including build input in a shell command', () => {
  expect(() => connectLaunchCommand('https://example.com/app/', 'latest --other')).toThrow('ARTIS_CONNECT_TAG');
});

it('omits query parameters and fragments when pairing across tabs', () => {
  expect(connectLaunchCommand('http://127.0.0.1:4173/artis/app/?example=canvas&prompt=hidden#ticket=hidden'))
    .toBe('pnpm app:connect --app-url http://127.0.0.1:4173/artis/app/');
  expect(connectLaunchCommand('https://example.com/fork/app/?example=canvas&project=private&prompt=secret#ticket=hidden', 'latest'))
    .toBe('npx @galacean/artis-connect --app-url https://example.com/fork/app/');
  expect(connectLaunchCommand('https://example.com/fork/app/?example=unknown&prompt=secret&tag=latest'))
    .toBe('pnpm app:connect --app-url https://example.com/fork/app/');
});

it.each(Object.entries(commands))('uses the official CLI destination for %s without forwarding private state', (tag, command) => {
  const url = 'https://galacean.github.io/artis/app/';

  expect(connectLaunchCommand(url, tag)).toBe(command);
  expect(connectLaunchCommand(url + 'index.html?project=test#ticket=secret', tag)).toBe(command);
  expect(connectLaunchCommand(url)).toBe('pnpm app:connect --app-url ' + url);
});

it.each([
  'https://galacean.github.io/artis-preview/app/',
  'https://galacean.github.io:8443/artis/app/',
  'https://galacean.github.io.example.com/artis/app/',
])('keeps the full target for a different deployment at %s', url => {
  expect(connectLaunchCommand(url, 'latest')).toBe('npx @galacean/artis-connect --app-url ' + url);
});

it('uses the deployment directory for the session trace page', () => {
  expect(connectLaunchCommand('https://example.com/fork/app/session-trace.html?run=1', 'latest'))
    .toBe('npx @galacean/artis-connect --app-url https://example.com/fork/app/');
});

it('offers a fresh pairing command when a stored session has expired', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const rootElement = document.createElement('div');
  const root = createRoot(rootElement);
  const bootstrap = { automatic: true, connect: async () => { throw new Error('CONNECT_SESSION_EXPIRED'); } };

  mounted.push(() => root.unmount());
  await act(async () => { root.render(<ConnectGate bootstrap={bootstrap} title='Artis'><main>Home</main></ConnectGate>); });
  expect(rootElement.querySelector('h1')?.textContent).toBe('连接授权已过期');
  expect(rootElement.querySelector('.connect-command')?.textContent).toBe(`${executable} --app-url ${location.origin}/`);
  expect(rootElement.querySelector('.connect-action')).toBeNull();
  expect(rootElement.querySelector('main')).toBeNull();
});

it('reports application loading separately from connecting to a local service', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  const module = Promise.withResolvers<{ default: () => React.JSX.Element }>();
  const App = lazy(() => module.promise);
  const container = document.createElement('div');
  const root = createRoot(container);

  mounted.push(() => root.unmount());
  await act(async () => { root.render(<ConnectGate title='Artis'><App /></ConnectGate>); });
  expect(container.textContent).toBe('');
  await act(async () => { await vi.advanceTimersByTimeAsync(150); });
  expect(container.querySelector('.app-loading')).not.toBeNull();
  expect(container.textContent).not.toMatch(/正在连接|Connecting/);
  await act(async () => { module.resolve({ default: () => <main>Home</main> }); });
  expect(container.textContent).toBe('Home');
});

it('keeps the page uninitialized until pairing completes', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  const paired = Promise.withResolvers<Awaited<ReturnType<ConnectBootstrap['connect']>>>();
  const connect = vi.fn(() => paired.promise);
  const load = vi.fn(async () => ({ default: () => <main>Paired Home</main> }));
  const App = lazy(load);
  const container = document.createElement('div');
  const root = createRoot(container);

  mounted.push(() => root.unmount());
  await act(async () => { root.render(<ConnectGate bootstrap={{ automatic: true, connect }} title='Artis'><App /></ConnectGate>); });
  await act(async () => { await vi.advanceTimersByTimeAsync(150); });
  expect(container.querySelector('.app-loading')).not.toBeNull();
  expect(container.textContent).toMatch(/正在连接|Connecting/);
  expect(load).not.toHaveBeenCalled();
  await act(async () => { paired.resolve({} as Awaited<ReturnType<ConnectBootstrap['connect']>>); });
  expect(load).toHaveBeenCalledOnce();
  expect(container.textContent).toBe('Paired Home');
});
