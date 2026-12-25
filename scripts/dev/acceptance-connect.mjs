import { spawn } from 'node:child_process';

export const redact = value => String(value).replace(/document-previews\/[A-Za-z0-9_-]{43}/g, 'document-previews/[grant]').replace(/\/_artis\/connect\/[A-Za-z0-9_-]{43}/g, '/_artis/connect/[session]');

export async function startConnect(root, web, directory, processes) {
  const child = spawn(process.execPath, ['apps/connect/bin/artis-connect.mjs', '--app-url', web, '--data-dir', directory, '--no-open', '--json'], { cwd: root, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  processes.add(child);
  let errors = '';
  child.stderr.on('data', bytes => { errors += bytes; });
  const ready = await new Promise((resolve, reject) => {
    let buffer = '';
    const timer = setTimeout(() => reject(new Error('CLI startup timed out: ' + redact(errors))), 20000);
    child.once('error', reject);
    child.once('exit', code => { clearTimeout(timer); reject(new Error(`CLI exited ${code}: ${redact(errors)}`)); });
    child.stdout.on('data', bytes => {
      buffer += bytes;
      for (const line of buffer.split('\n')) {
        try { const value = JSON.parse(line); if (value.event === 'ready') { clearTimeout(timer); resolve(value); } } catch {}
      }
    });
  });
  return { child, ready };
}
export async function stopConnect(child, processes) {
  if (child.exitCode !== null || child.signalCode !== null) { processes.delete(child); return; }
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('CLI shutdown timed out.')); }, 15000);
    child.once('exit', () => { clearTimeout(timer); resolve(); });
    child.kill('SIGINT');
  });
  processes.delete(child);
}
