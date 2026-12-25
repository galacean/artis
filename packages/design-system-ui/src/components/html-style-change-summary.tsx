import { ArrowRightOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useId, useState } from 'react';
import type { TailwindClassDiff } from '@galacean/design-system/html-style-authoring';
import type { HtmlStyleFieldSchema } from './html-element-quick-edit-types';
import { readColorChannels } from './html-style-input-validation';
import { summarizeStyleChanges } from './html-style-change-summary-utils';

function formatValue (value: string, field: HtmlStyleFieldSchema): string {
  const option = [...(field.options ?? []), ...(field.presets ?? [])].find(option => option.value === value);

  if (option) {
    return option.label;
  }
  const keyword = ({ auto: '自动', none: '无', normal: '默认', thin: '细', medium: '中', thick: '粗', currentColor: '跟随文字颜色' } as Record<string, string>)[value];

  if (keyword) {
    return keyword;
  }
  if (/(?:var|calc|clamp|min|max)\(/.test(value)) {
    return value.includes('var(') ? '随规范设置' : '自动适配';
  }
  if (field.property === 'opacity' && Number.isFinite(Number(value))) {
    return `${Number((Number(value) * 100).toFixed(1))}%`;
  }
  if (field.control === 'font-family') {
    return value.split(',')[0].trim().replace(/^['"]|['"]$/g, '');
  }
  if (field.control === 'color') {
    const color = readColorChannels(value);

    if (color) {
      return `${color.hex}${color.alpha === 1 ? '' : ` · ${Number((color.alpha * 100).toFixed(1))}%`}`;
    }
  }
  if (field.property === 'box-shadow') {
    return '自定义阴影';
  }

  return value.replace(/(-?(?:\d+\.?\d*|\.\d+))(px|rem|em|vw|vh|%)/g, '$1 $2');
}

function ChangeValue ({ value, field, emptyLabel }: { value?: string; field: HtmlStyleFieldSchema; emptyLabel: string }) {
  const color = field.control === 'color' && value && !value.includes('var(') ? value : undefined;
  const label = value === undefined ? emptyLabel : formatValue(value, field);

  return <span className="artis-change-value" title={label}>
    {color ? <i aria-label={label} style={{ backgroundColor: color }} /> : null}
    <span>{label}</span>
  </span>;
}

/** The value before and after the attribute modification. */
export type HtmlStylePropertyChange = { property: string; before?: string; after?: string; context?: string; scope?: string }

/** Display the differences in CSS properties before and after editing. */
export function HtmlStyleChangeSummary ({ diff, changes: explicitChanges, fields, tailwindConfig }: {
  diff?: TailwindClassDiff;
  changes?: HtmlStylePropertyChange[];
  fields: HtmlStyleFieldSchema[];
  tailwindConfig?: unknown;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const fieldMap = new Map(fields.map(field => [field.property, field]));
  const changes = (explicitChanges ?? (diff ? summarizeStyleChanges(diff, tailwindConfig) : [])).filter(change => fieldMap.has(change.property));

  if (!changes.length) {
    return null;
  }

  return <div className="artis-ds-ui-html-change-summary" aria-label="本次修改">
    <header><strong>本次修改</strong><span>{changes.length} 项</span></header>
    <div id={id}>
      {(expanded ? changes : changes.slice(0, 3)).map(change => {
        const field = fieldMap.get(change.property)!;

        return <div className="artis-change-row" key={`${change.context}:${change.property}`}>
          {change.scope ? <small>{change.scope}</small> : null}
          <span className="artis-change-label">{field.label}</span>
          <ChangeValue value={change.before} field={field} emptyLabel="原样式" />
          <ArrowRightOutlined className="artis-change-arrow" aria-label="改为" />
          <ChangeValue value={change.after} field={field} emptyLabel="跟随页面" />
        </div>;
      })}
    </div>
    {changes.length > 3 ? <Button type="text" size="small" aria-expanded={expanded} aria-controls={id} onClick={() => {
      setExpanded(!expanded);
    }}>{expanded ? '收起' : `展开其余 ${changes.length - 3} 项修改`}</Button> : null}
  </div>;
}
