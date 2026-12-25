/**
 * Build the Artis package version by injecting `__VERSION__` from Rollup (`scripts/rollup-config-helper.js`).
 * Test or revert to unknown if not injected environment; `meta.artisVersion` is used to identify the version of the message.
 */
declare const __VERSION__: string | undefined;

/** The Artis package version; must match the version specified in the package.json file. */
export const ARTIS_VERSION: string = typeof __VERSION__ !== 'undefined'
  ? __VERSION__
  : 'unknown';
