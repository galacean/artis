import { expect, it } from 'vitest';
import { assertBundledViewer, scriptDependencies, UnbundledViewerError } from '../src/document-dependencies';

it('distinguishes syntax from documentation, comments and ordinary strings', () => {
  const source = `// import library from 'https://cdn.test/lib.js';
    const example = 'fetch("https://cdn.test/example")';
    window.renderViewer = root => { root.textContent = example; };`;

  expect(scriptDependencies(source)).toEqual([]);
  expect(() => assertBundledViewer(source)).not.toThrow();
});

it.each([
  'import x from "./lib.js";', 'export { x } from "./lib.js";', 'export * from "./lib.js";',
  'import("https://cdn.test/lib.js");', 'import(moduleName);', 'importScripts("./lib.js");',
  'fetch("https://cdn.test/data");', 'window.fetch(`https://cdn.test/data`);',
  'new Worker("./worker.js");', 'new URL("./texture.png", import.meta.url);',
])('rejects unbundled imports and runtime resource loaders: %s', source => {
  expect(() => assertBundledViewer(source)).toThrow(UnbundledViewerError);
});

it('permits embedded data and defers computed resource addresses to the runtime policy', () => {
  expect(() => assertBundledViewer('fetch("data:application/json,{}");')).not.toThrow();
  expect(() => assertBundledViewer('fetch(locationFromTheFile);')).not.toThrow();
  expect(() => assertBundledViewer('const documentation = new URL("https://docs.test/"); window.open(documentation.href);')).not.toThrow();
  expect(() => assertBundledViewer('await Promise.resolve();')).toThrow();
  expect(() => assertBundledViewer('export const value = 1;')).toThrow();
});

it('collects document module paths and literal runtime resource addresses', () => {
  expect(scriptDependencies('import "./lib.js"; import("./lazy.js"); fetch("https://remote.test/data");')).toEqual([
    { kind: 'resource', value: 'https://remote.test/data' },
    { kind: 'module', value: './lazy.js' },
    { kind: 'module', value: './lib.js' },
  ]);
});
