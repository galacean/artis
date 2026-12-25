import { isBuiltin } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'vite';
import { parsePluginPackage } from '@galacean/artis-app-protocol';
import { assertBundledViewer } from '../document-dependencies.js';

/** Use only installed browser modules. Do not run the author's Vite config or load their .env files. */
export async function bundleViewer(entry: string): Promise<string> {
  const result = await build({
    root: path.dirname(entry),
    configFile: false,
    envFile: false,
    publicDir: false,
    logLevel: 'silent',
    css: { postcss: { plugins: [] } },
    plugins: [{
      name: 'local-viewer-dependencies',
      enforce: 'pre',
      resolveId(source) {
        if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(source) || isBuiltin(source)) {
          throw new Error(`Viewer dependencies must be local browser modules: ${source}`);
        }
      },
    }],
    build: {
      write: false,
      minify: false,
      lib: { entry, name: 'ArtisViewer', formats: ['iife'] },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });
  const output = (Array.isArray(result) ? result : [result]).flatMap(item => 'output' in item ? item.output : []);
  const chunk = output[0];

  if (output.length !== 1 || chunk.type !== 'chunk' || chunk.imports.length || chunk.dynamicImports.length) {
    throw new Error('A Viewer must compile to one self-contained script.');
  }

  return chunk.code;
}

export async function packViewer(entry: string, manifest: string, out: string) {
  const metadata = JSON.parse(await readFile(manifest, 'utf8')) as {
    contributes?: { renderers?: Array<{ script?: string } | null> };
  };
  const renderers = metadata?.contributes?.renderers;
  const targets = Array.isArray(renderers) ? renderers.filter(renderer => renderer !== null && renderer.script === undefined) : [];

  if (targets.length !== 1 || !targets[0]) { throw new Error('Provide exactly one renderer without a script.'); }
  if (out === entry || out === manifest) { throw new Error('Use a different path for the package output.'); }
  targets[0].script = await bundleViewer(entry);
  const json = JSON.stringify(parsePluginPackage(metadata, assertBundledViewer));

  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, json);

  return { path: out, bytes: Buffer.byteLength(json) };
}
