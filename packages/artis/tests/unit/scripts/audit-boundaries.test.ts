import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { auditBoundaries } from '../../../scripts/audit-boundaries.mjs';

function audit (files: Record<string, string>) {
  const directory = mkdtempSync(path.join(tmpdir(), 'artis-boundaries-'));
  const src = path.join(directory, 'src');

  try {
    for (const [file, content] of Object.entries(files)) {
      const target = path.join(src, file);

      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, content);
    }

    return auditBoundaries(src).issues;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const modules = {
  'internal.ts': `
    /** @internal */
    export function setup () {}
    /** @internal */
    export const state = {};
    /** @package */
    export type Options = { id: string };
    export const allowed = 1;
  `,
  'public/index.ts': "export * from '../internal';",
  'recursive.ts': "export * from './public'; export type * as loop from './recursive';",
};

it('allows public declarations even when an unrelated internal symbol has the same name', () => {
  expect(audit({
    ...modules,
    'index.ts': "export { allowed as setup } from './internal'; export type Options = string;",
  })).toEqual([]);
});

it.each([
  ["export * from './public';", ['Options', 'setup', 'state']],
  ["export type * from './internal';", ['Options', 'setup', 'state']],
  ["import { setup } from './internal'; export { setup as install };", ['install']],
  ["export type { Options as PublicOptions } from './internal';", ['PublicOptions']],
  ["export * as helpers from './recursive';", ['helpers.Options', 'helpers.setup', 'helpers.state']],
  ['/** @internal */ export default class Private {}', ['default']],
  ["export { default as install } from './default';", ['install']],
] as const)('detects private exports through %s', (entry, expected) => {
  const issues = audit({
    ...modules,
    'index.ts': entry,
    'default.ts': '/** @internal */ export default function setup () {}',
  });

  expect(issues.map(issue => issue.rule)).toEqual(expected.map(() => 'public-internal-export'));
  expect(issues.map(issue => issue.specifier).sort()).toEqual(expected);
});

it('checks dependencies across domains including type queries and dynamic imports', () => {
  const issues = audit({
    'index.ts': 'export {};',
    'core/index.ts': `
      import type { A } from '../features';
      export { B } from '../utils';
      type C = import('../artis').C;
      const load = () => import('@galacean/effects');
      const legacy = require('@galacean/artis/core');
      import '@galacean/effects-plugin-ffd';
    `,
    'core/predict/index.ts': "import '../../utils';",
    'core/scene-io/protocol/types.ts': "import '../../store';",
    'utils/index.ts': "import type { C } from '../core';",
    'shared/index.ts': "export * from '@galacean/effects';",
  });

  expect(issues.map(issue => issue.rule)).toEqual([
    'core-domain-direction', 'cross-domain-re-export', 'core-domain-direction',
    'runtime-facade', 'self-subpath-import', 'runtime-facade', 'predict-self-contained',
    'scene-protocol-independence', 'utils-purity',
  ]);
});

it('detects runtime cycles without treating type-only edges as runtime imports', () => {
  const issues = audit({
    'index.ts': `
      import type { A } from './a';
      import { type B } from './b';
      export type { C } from './c';
      import { D, type E } from './d.js';
      import './side-effect';
    `,
    'a.ts': "import './index';",
    'b.ts': "import './index';",
    'c.ts': "import './index';",
    'd.ts': "export * from './lazy';",
    'lazy.ts': "const load = () => import('./index');",
    'side-effect.ts': "require('./side-effect');",
  });

  expect(issues.map(issue => issue.specifier)).toEqual([
    'src/d.ts -> src/lazy.ts -> src/index.ts -> src/d.ts',
    'src/side-effect.ts -> src/side-effect.ts',
  ]);
});
