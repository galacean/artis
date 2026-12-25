import * as v from 'valibot';
import { pluginLocalesSchema, pluginMessageKey } from './plugin-locales';
import { composerFields, composerModeSchema } from './plugin-composer';
import { pluginConfigSchema } from './plugin-config';
import { isDocumentMediaType } from './document';

const version = v.pipe(v.string(), v.regex(/^[\w.+-]{1,40}$/));
const label = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(60), v.regex(/^[^\r\n]+$/));
const id = v.pipe(v.string(), v.maxLength(28), v.regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/));
const description = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(512), v.regex(/^[^\r\n]+$/));
const skill = v.strictObject({
  id, description, instructions: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(65536)),
});
const renderer = v.strictObject({
  id, name: label, nameKey: v.optional(pluginMessageKey),
  mediaTypes: v.optional(v.array(v.pipe(v.string(), v.check(item => isDocumentMediaType(item) && item !== 'application/octet-stream'))), []),
  extensions: v.optional(v.array(v.pipe(v.string(), v.regex(/^\.[a-z0-9_-]{1,32}$/))), []),
  sample: v.strictObject({
    name: v.pipe(v.string(), v.regex(/^[^/\\\p{Cc}]{1,128}$/u)),
    mediaType: v.pipe(v.string(), v.check(isDocumentMediaType)),
    text: v.optional(v.string()), base64: v.optional(v.string()),
  }),
  script: v.pipe(v.string(), v.minLength(1)),
});

const schema = v.strictObject({
  apiVersion: v.literal(1), id, name: label, version, description,
  nameKey: v.optional(pluginMessageKey), descriptionKey: v.optional(pluginMessageKey), locales: v.optional(pluginLocalesSchema),
  config: v.optional(pluginConfigSchema),
  contributes: v.strictObject({
    composerMode: v.optional(composerModeSchema),
    skills: v.optional(v.pipe(v.array(skill), v.maxLength(16)), []),
    renderers: v.optional(v.pipe(v.array(renderer), v.maxLength(16)), []),
  }),
});

/** Content and extensions for installed plugins, including renderers, etc. */
export type PluginPackage = v.InferOutput<typeof schema>;
/** The plugin package includes script definitions and example renderers. */
export type PackageRenderer = v.InferOutput<typeof renderer>;
/** Hosts can choose renderers with metadata associated by hash to the script content. */
export type RendererDescriptor = Omit<PackageRenderer, 'script' | 'sample'> & { hash: string };
/** The upper limit for the size of a single plugin package, in bytes. */
export const pluginPackageLimit = 8 * 1024 * 1024;

/** Analyze the plugin package, and use the provided verification function by the caller to validate the script entry point. */
export function parsePluginPackage(input: unknown, checkScript: (script: string, requireEntry: true) => void): PluginPackage {
  const result = v.safeParse(schema, input);

  if (!result.success || new TextEncoder().encode(JSON.stringify(result.output)).length > pluginPackageLimit) {
    throw new Error('Invalid Artis plugin package');
  }
  const { skills, renderers, composerMode } = result.output.contributes;

  if (composerMode) {
    if (!skills.some(entry => entry.id === composerMode.skill)) { throw new Error('Composer mode requires a skill in this package.'); }
    composerFields(composerMode, result.output.config);
  }

  if (!skills.length && !renderers.length) { throw new Error('Provide at least one skill or renderer.'); }
  for (const entries of [skills, renderers]) {
    if (new Set(entries.map(entry => entry.id)).size !== entries.length) { throw new Error('Duplicate contribution ID.'); }
  }
  for (const { mediaTypes, extensions, script, sample } of renderers) {
    const count = mediaTypes.length + extensions.length;

    if (!count || count > 32) { throw new Error('Provide file formats and window.renderViewer.'); }
    if ((sample.text === undefined) === (sample.base64 === undefined)
        || (sample.base64 !== undefined && (!sample.base64 || sample.base64.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(sample.base64)))
        || (sample.text !== undefined && new TextEncoder().encode(sample.text).length > 256 * 1024)
        || (sample.base64?.replace(/=+$/, '').length ?? 0) > Math.ceil(256 * 1024 * 4 / 3)
        || (mediaTypes.length ? !mediaTypes.includes(sample.mediaType) : !extensions.some(ext => sample.name.toLowerCase().endsWith(ext)))) {
      throw new Error('Provide a matching renderer sample with name, mediaType and either text or base64, up to 256 KiB.');
    }
    checkScript(script, true);
  }

  return result.output;
}

/** Check if the file name includes the plugin package suffix `.artis-plugin.json` (where the caller should provide the original file name instead of the hash path). */
export function isPluginPackageFile(name: string): boolean {
  return /\.artis-plugin\.json$/i.test(name);
}
