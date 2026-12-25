/**
 * @galacean/artis public package entry point.
 *
 * The public API is gathered from the domain-specific public barrel.
 * When changing the behavior of the user, update the documentation and the changelog.
 */
import './shared/galacean/effects-math-compat';
import { ARTIS_VERSION } from './shared/version';

export * from './public/artis';
export * from './public/core';
export * from './public/utils';
export * from './public/features';
export * from './public/shared';
export { Effects, EditorGizmo, Model, Spine, Multimedia, RichText, FFD, GUI } from './shared/effects';

/** The current Artis package version is injected at build time from the package.json file. */
export const version: string = ARTIS_VERSION;

// Load and display a version banner immediately upon loading: Hosts should be able to take screenshots of the console logs containing the version number, without the need for additional queries.
console.info('%c[@galacean/artis]', 'color: #AA0100', `v${version}`);
