import * as v from 'valibot';
import { pluginMessageKey } from './plugin-locales';

const title = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(100), v.regex(/^[^\r\n]+$/));
const text = v.pipe(v.string(), v.maxLength(512));
const number = v.pipe(v.number(), v.finite());
const base = {
  title, titleKey: v.optional(pluginMessageKey), descriptionKey: v.optional(pluginMessageKey), scope: v.picklist(['service', 'project', 'user']),
  agent: v.optional(v.boolean()), description: v.optional(text),
};

/** @hidden */
export const settingKey = v.pipe(v.string(), v.regex(/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/), v.check(key => !Object.hasOwn(Object.prototype, key)));
/** @hidden */
export const settingLabel = { title, titleKey: base.titleKey };
/** @hidden */
export const numericSetting = { type: v.literal('number'), default: number, min: v.optional(number), max: v.optional(number), step: v.optional(v.pipe(number, v.minValue(0.000001))) };
/** @hidden */
export const selectSetting = { type: v.literal('select'), default: text, options: v.pipe(v.array(v.strictObject({ label: title, labelKey: v.optional(pluginMessageKey), value: text })), v.minLength(1), v.maxLength(64)) };
const field = v.variant('type', [
  v.strictObject({ ...base, type: v.literal('boolean'), default: v.boolean() }),
  v.strictObject({ ...base, ...numericSetting }),
  v.strictObject({ ...base, type: v.literal('string'), default: text }),
  v.strictObject({ ...base, ...selectSetting }),
]);

/** Plugin settings include type, scope, default value, and optional constraints. */
export type PluginField = v.InferOutput<typeof field>;
/** Set of plugin configuration fields as specified by the settings key. */
export type PluginConfig = Record<string, PluginField>;
/** Set the scope to take effect, which can be for services, projects, or users. */
export type PluginScope = PluginField['scope'];
/** The allowed value types for a single plugin configuration field. */
export type PluginValue = string | number | boolean;
/** Plugin configuration values organized by field keys. */
export type PluginValues = Record<string, PluginValue>;
/** Override values provided by the plugin scope. */
export type PluginOverrides = { revision: number; values: PluginValues };
/** Host saves plugin configuration values. */
export type PluginSettings = { identity: string; service: PluginOverrides; project?: PluginOverrides };
/** Modify the content submitted when changing the settings of a specified plugin. */
export type PluginSettingsUpdate = Partial<Pick<PluginSettings, 'service' | 'project'>> & { identity: string };
/** A list of candidate labels and their values indexed by plugin field keys. */
export type PluginOptions = Record<string, { label: string; value: string }[]>;

/** Check plugin settings to ensure they conform to the type, range, and step constraints of the fields. */
export function validSetting(field: PluginField, value: unknown): value is PluginValue {
  switch (field.type) {
    case 'boolean': return typeof value === 'boolean';
    case 'string': return typeof value === 'string' && value.length <= 512;
    case 'select': return field.options.some(option => option.value === value);
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < (field.min ?? -Infinity) || value > (field.max ?? Infinity)) { return false; }
      if (field.step === undefined) { return true; }
      const units = (value - (field.min ?? 0)) / field.step;

      return Number.isFinite(units) && Math.abs(Math.round(units) - units) < 1e-7;
    }
  }
}

/** Schema for validating plugin setting declarations, scopes, and defaults. */
export const pluginConfigSchema = v.pipe(
  v.record(settingKey, field),
  v.check(config => {
    const entries = Object.entries(config);

    return entries.length > 0 && entries.length <= 32 && entries.every(([, definition]) =>
      !(definition.scope === 'user' && definition.agent)
      && validSetting(definition, definition.default)
      && (definition.type !== 'select' || new Set(definition.options.map(item => item.value)).size === definition.options.length));
  }),
);

/** Validate the plugin settings within a specified scope to ensure they do not override the value. */
export function pluginOverrides(config: PluginConfig, scope: PluginScope, input: unknown): PluginValues {
  if (!input || typeof input !== 'object' || Array.isArray(input)) { throw new Error('Invalid settings'); }
  const values: PluginValues = {};

  for (const [key, value] of Object.entries(input)) {
    const definition = config[key];

    const allowed = definition?.scope === scope || (scope === 'service' && definition?.scope === 'project');

    if (!Object.hasOwn(config, key) || !allowed || !validSetting(definition, value)) {
      throw new Error('Invalid setting: ' + key);
    }
    // An explicit project choice must survive later service changes, even when equal to the built-in value.
    if (scope === 'project' || definition.default !== value) { values[key] = value; }
  }

  return values;
}

/** Project choices override service defaults. Personal settings come from the current browser. */
export function resolvePluginConfig(config: PluginConfig, stored?: Partial<PluginSettings>, user: PluginValues = {}): PluginValues {
  return Object.fromEntries(Object.entries(config).map(([key, definition]) => {
    if (definition.scope === 'user') { return [key, user[key] ?? definition.default]; }
    const project = definition.scope === 'project' ? stored?.project?.values[key] : undefined;

    return [key, project ?? stored?.service?.values[key] ?? definition.default];
  }));
}
