import path from 'node:path';
import { readFileSync } from 'node:fs';
import { runsFile } from '../../packages/service-host/src/processes.mjs';
const inside = (directory, root) => directory === root || directory.startsWith(root + path.sep);
// The listener may have outlived the launcher and its registration record.
export function artisCheckout(directory) {
  if (!directory) return;
  const parent = path.dirname(directory);
  const root = path.basename(parent) === 'apps' && ['web', 'daemon', 'backend', 'connect'].includes(path.basename(directory))
    ? path.dirname(parent) : directory;
  try {
    const packageName = app => JSON.parse(readFileSync(path.join(root, 'apps', app, 'package.json'), 'utf8')).name;
    if (packageName('web') === '@galacean/artis-agent-web' && packageName('daemon') === '@galacean/artis-agent-daemon') return root;
  } catch { /* Unknown checkout. Never offer to stop it. */ }
}

export function identifyService(entry, directory, root) {
  // A proxy's child belongs to its launcher, which may live in another checkout.
  if (/\/start-service-app\.mjs(?:\s|$)/.test(entry.parentCommand ?? '')) return;
  const command = entry.command;
  if (/^\S+\s+(?:-e|--eval|-p|--print)(?:=|\s)/.test(command)) return;
  const runs = file => runsFile(entry, directory, path.join(root, file));
  if (runs('scripts/services.mjs') && /\bservices\.mjs up(?:\s|$)/.test(command) && !/ --(?:status|help)\b/.test(command)) return '统一启动器';
  if (runs('scripts/start-service-app.mjs')) {
    const tokenFile = / --token-file (.+?)(?= --|$)/.exec(command)?.[1];

    return tokenFile && !inside(path.resolve(directory, tokenFile), root) ? undefined : 'App 代理';
  }
  if (runs('apps/connect/bin/artis-connect.mjs') || runs('bin/artis-connect')) return 'Connect CLI';
  for (const [app, label] of [['daemon', 'Local daemon'], ['backend', 'OpenSandbox backend']]) {
    if (runs('apps/' + app + '/dist/main.js') || runs('apps/' + app + '/src/main.ts')) return label;
    if (directory === path.join(root, 'apps', app) && /(?:tsx|--import)\b/.test(command)
        && /(?:^|\s)src\/main\.ts(?:\s|$)/.test(command) && !/ (?:-e|--eval)\s/.test(command)) return label;
  }
  if (directory === path.join(root, 'apps/web')) {
    // pnpm's shim may invoke Vite via a long path into the virtual store.
    const script = command.replace(/^\S+\s+/, '').replace(root + path.sep, '');
    if (/^(?:\S+\/)?vite\/bin\/vite\.js(?:\s|$)/.test(script) || runs('apps/web/node_modules/.bin/vite')) return 'Web';
  }
  if (/tsc(?:\.js)?\s.*--watch/.test(command) && directory === path.join(root, 'packages/app-server')) return 'App Server 编译监听';
  if (/(?:pnpm(?:\.cjs)?)(?:\s|$)/.test(command) && (
    /(?:\s)(?:app:up|dev:agent(?::(?:local|remote|backend))?)(?:\s|$)/.test(command)
    || /--filter\s+@galacean\/artis-(?:agent-(?:web|daemon|backend)|app-server)\s+(?:dev(?::once)?)(?:\s|$)/.test(command)
  )) return 'App 启动命令';

  return undefined;
}

// Broader scope for "make stop-dev". Never signal a process just because it
// happens to own a default port (another checkout may be using it).
export function developmentService(entry, directory, root) {
  const label = identifyService(entry, directory, root);
  if (label) return label;
  if (!/vite(?:\.js)?(?:\s|$)/.test(entry.command)) return;
  if (['site', 'web-packages/artis', 'web-packages/design-system'].includes(path.relative(root, directory))) return 'Vite 开发服务';
  if (directory === path.join(root, 'packages/artis') && entry.command.includes('vite.e2e.config')) return 'Artis E2E';
}
