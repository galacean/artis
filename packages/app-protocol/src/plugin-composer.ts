import * as v from 'valibot';
import { numericSetting, selectSetting, settingKey, settingLabel, validSetting } from './plugin-config';
import type { PluginConfig, PluginField } from './plugin-config';
import { pluginMessageKey } from './plugin-locales';

const icon = v.picklist(['appstore', 'picture', 'video', 'audio', 'swatchbook', 'code', 'sliders', 'bulb', 'tool', 'desktop', 'smartphone']);
const icons = v.optional(v.pipe(v.array(icon), v.minLength(1), v.maxLength(64)));
const inline = { key: settingKey, ...settingLabel };
const control = v.union([
  v.strictObject({ configKey: settingKey, icons }),
  v.strictObject({ ...inline, type: v.literal('boolean'), default: v.boolean() }),
  v.strictObject({ ...inline, ...numericSetting }),
  v.strictObject({ ...inline, ...selectSetting, icons }),
]);

export const composerModeSchema = v.strictObject({
  skill: v.pipe(v.string(), v.regex(/^[a-z][a-z0-9-]{0,27}$/)),
  label: settingLabel.title, labelKey: v.optional(pluginMessageKey),
  icon: v.optional(icon, 'appstore'),
  placeholder: v.optional(settingLabel.title), placeholderKey: v.optional(pluginMessageKey),
  controls: v.optional(v.pipe(v.array(control), v.maxLength(8)), []),
});

/** A composer mode selects a bundled skill. The host assigns the mode ID. */
export type PluginComposerMode = v.InferOutput<typeof composerModeSchema>;

/** Share field definitions across installation, rendering and submission. Only agent-readable settings can be bound to controls. */
export function composerFields(mode: PluginComposerMode, config: PluginConfig = {}) {
  const keys = new Set<string>();

  return mode.controls.map(control => {
    const key = 'configKey' in control ? control.configKey : control.key;
    const field: PluginField | undefined = 'configKey' in control ? config[key] : { ...control, scope: 'project', agent: true };
    const optionIcons = 'icons' in control ? control.icons : undefined;

    if (keys.has(key) || field === undefined || field.scope === 'user' || field.agent !== true || field.type === 'string'
      || !validSetting(field, field.default) || ('key' in control && Object.hasOwn(config, key))
      || (field.type === 'select' && new Set(field.options.map(option => option.value)).size !== field.options.length)
      || (optionIcons && (field.type !== 'select' || optionIcons.length !== field.options.length))) {
      throw new Error('Invalid composer control: ' + key);
    }
    keys.add(key);

    return { key, field, icons: optionIcons, linked: 'configKey' in control };
  });
}
