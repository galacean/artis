import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { WORKSPACE_PROTOCOL_VERSION } from '@galacean/artis-workspace';
import { workspaceToolDirectory } from '@galacean/artis-workspace/node';

const run = promisify(execFile);

it('checks documents and packs Viewers with only the sandbox runtime dependencies installed', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-cli-sandbox-'));
  const source = path.resolve(workspaceToolDirectory, '..');
  const cli = (...args: string[]) => run(process.execPath, ['dist/cli.js', ...args], { cwd: root, timeout: 10000 });

  try {
    for (const file of ['package.json', 'dist']) {
      await cp(path.join(source, file), path.join(root, file), { recursive: true });
    }
    await mkdir(path.join(root, 'node_modules'));
    for (const dependency of ['typescript', 'vite']) {
      await symlink(path.join(source, 'node_modules', dependency), path.join(root, 'node_modules', dependency), 'junction');
    }
    await mkdir(path.join(root, 'reader'));
    const renderer = { id: 'read', name: 'Note', extensions: ['.txt'], sample: { name: 'test.txt', mediaType: 'text/plain', text: 'Test' } };

    await writeFile(path.join(root, 'reader/viewer.js'), 'window.renderViewer = (root, file) => { root.textContent = file.name; };');
    await writeFile(path.join(root, 'reader/manifest.json'), JSON.stringify({
      apiVersion: 1, id: 'note', name: 'Note', version: '1.0.0', description: 'Test', contributes: { renderers: [renderer] },
    }));
    const output = 'note.artis-plugin.json';
    const packed = await cli('pack-viewer', '--root', 'reader', '--entry', 'viewer.js', '--manifest', 'manifest.json', '--out', output);
    const file = path.join(root, 'reader', output);
    const contents = await readFile(file, 'utf8');

    expect(JSON.parse(packed.stdout)).toEqual({ path: await realpath(file), bytes: Buffer.byteLength(contents) });
    expect(JSON.parse(contents).contributes.renderers[0].script).toContain('window.renderViewer');
    await expect(cli('pack-viewer', '--entry', 'viewer.js')).rejects.toMatchObject({ stderr: expect.stringContaining('--manifest') });

    await cli('init', '--root', 'project');
    await mkdir(path.join(root, 'project/output/site'));
    await writeFile(path.join(root, 'project/works/site.tsx'), 'export default <Document id="site" src="output/site/index.html" root="output/site"/>;');
    await writeFile(path.join(root, 'project/output/site/index.html'), '<script type="module">import "./page.js"</script>');
    await expect(cli('check', '--root', 'project')).rejects.toMatchObject({ stdout: expect.stringContaining('DOCUMENT_DEPENDENCY') });
    await writeFile(path.join(root, 'project/output/site/page.js'), 'export const title = "Page";');
    expect(JSON.parse((await cli('check', '--root', 'project')).stdout).status).toBe('ready');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('exposes help and version without starting a service or touching an unrelated repository', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'artis-cli-'));
  const cli = (...args: string[]) => run(path.join(workspaceToolDirectory, 'artis-workspace'), args, { cwd: root, timeout: 5000 });

  try {
    expect((await cli('init', '--help')).stdout).toContain('help components');
    expect((await cli('help', 'components')).stdout).toContain('<Document');
    expect((await cli('pack-viewer', '--help')).stdout).toContain('window.renderViewer');
    expect((await cli('help', 'projects')).stdout).toContain('build-work demo');
    expect((await cli('help', 'diagnostics')).stdout).toContain('FILE_CONFLICT');
    expect((await cli('--version')).stdout).toContain('workspace protocol ' + WORKSPACE_PROTOCOL_VERSION);
    await expect(cli('help', 'unknown')).rejects.toMatchObject({ code: 1 });
    await expect(cli('typo')).rejects.toMatchObject({ code: 1 });
    expect(await readdir(root)).toEqual([]);

    const external = path.join(root, 'AGENTS.md');

    await writeFile(external, 'External instructions');
    await expect(cli('init')).rejects.toMatchObject({ code: 1 });
    expect(await readFile(external, 'utf8')).toBe('External instructions');
    await cli('init', '--root', 'project');
    await writeFile(path.join(root, 'project/AGENTS.md'), 'old');
    await cli('init', '--root', 'project');
    expect(await readFile(path.join(root, 'project/AGENTS.md'), 'utf8')).toContain('artis-workspace help');
    expect(await readdir(path.join(root, 'project'))).not.toContain('skills');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
