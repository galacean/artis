import type { ElementEditorControlSchema } from '@galacean/design-system/element-editor';

type LengthOptions = Pick<ElementEditorControlSchema, 'presets' | 'units' | 'defaultUnit' | 'customDefault' | 'step'>
const units = (...values: string[]) => values.map(value => ({ label: value || '倍数', value }));
const auto = { label: '自动', value: 'auto' };
const normal = { label: '默认', value: 'normal' };

/** HTML property semantics stay in the HTML schema, outside the generic control. */
export function htmlLengthFieldOptions (property: string): LengthOptions {
  if (property === 'letter-spacing') {
    return { presets: [normal], units: units('px', 'em', 'rem'), defaultUnit: 'px', customDefault: 0, step: 0.1 };
  }
  if (property === 'line-height') {
    return { presets: [normal], units: units('', 'px', 'em', 'rem', '%'), defaultUnit: '' };
  }
  if (property === 'z-index') {
    return { presets: [auto], units: [{ label: '层', value: '' }], defaultUnit: '', step: 1 };
  }
  if (property === 'width' || property === 'height') {
    return {
      presets: [
        auto,
        { label: '适应内容', value: 'fit-content' },
        { label: '最小内容', value: 'min-content' },
        { label: '最大内容', value: 'max-content' },
      ],
    };
  }
  if (/^min-(width|height)$/.test(property)) {
    return {
      presets: [
        auto,
        { label: '适应内容', value: 'fit-content' },
        { label: '最小内容', value: 'min-content' },
        { label: '最大内容', value: 'max-content' },
      ],
    };
  }
  if (/^max-(width|height)$/.test(property)) {
    return {
      presets: [
        { label: '不限制', value: 'none' },
        { label: '适应内容', value: 'fit-content' },
        { label: '最小内容', value: 'min-content' },
        { label: '最大内容', value: 'max-content' },
      ],
    };
  }
  if (/^margin(?:-|$)/.test(property) || ['left', 'right', 'top', 'bottom'].includes(property)) {
    return { presets: [auto] };
  }
  if (property === 'gap') {
    return { presets: [normal] };
  }

  return {};
}
