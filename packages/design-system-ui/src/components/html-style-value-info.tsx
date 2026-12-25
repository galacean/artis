import { InfoCircleOutlined } from '@ant-design/icons';
import { Button, Popover } from 'antd';
import type { ReactNode } from 'react';
import type { ElementStyleInspection } from '@galacean/design-system/element-editor';
import { getTargetingPopupContainer } from './element-editor-popup';
import { describeStyleValue, isContextualColor, isStyleExpression } from './html-style-value-description';

export function HtmlStyleValueInfo ({ value, property, label, inspection, source, summary, color = false }: {
  value: string;
  property?: string;
  label: string;
  inspection?: ElementStyleInspection;
  source?: ReactNode;
  summary?: string;
  color?: boolean;
}) {
  const unavailable = inspection?.resolved === false;
  const description = describeStyleValue(value, property);
  const actual = inspection?.resolved ? inspection.computedValue : undefined;
  const actualLabel = actual && ['normal', 'auto', 'none'].includes(actual) ? describeStyleValue(actual, property) : actual;

  return <div className="artis-ds-ui-style-value-context" data-style-value-info>
    <Popover title={`${label}设置`} trigger={['hover', 'click']} getPopupContainer={getTargetingPopupContainer} content={<div className="artis-ds-ui-style-value-details">
      <dl>
        <dt>当前显示</dt><dd>{actualLabel ?? (unavailable ? '无法从当前设置读取' : isStyleExpression(value) || isContextualColor(value) ? '暂未读取实际结果' : value || '未设置')}</dd>
        <dt>设置方式</dt><dd>{description}</dd>
        {summary ? <><dt>说明</dt><dd>{summary}</dd></> : null}
        {source ? <><dt>来源</dt><dd>{source}</dd></> : null}
        {inspection?.token ? <><dt>设计规范</dt><dd>{inspection.token.token}</dd></> : null}
        <dt>当前设置</dt><dd><code>{value || '未设置'}</code></dd>
      </dl>
      <p>{unavailable ? '页面可能仍有默认显示效果，但不能将它当作这条设置的有效结果。' : color ? '编辑具体颜色后将仅修改当前节点，不再跟随原颜色设置。' : '使用固定值后将仅修改当前节点，不再跟随原公式或规范变化。'}</p>
      {color && /(?:color\(display-p3|oklch\(|oklab\()/i.test(value) ? <p>通过色板或不透明度修改时，将转换为常用 RGB 颜色，广色域效果可能变化。</p> : null}
    </div>}>
      <Button type="text" size="small" icon={<InfoCircleOutlined />} aria-label={`查看${label}设置`} onMouseDown={event => {
        event.preventDefault();
      }} onClick={event => {
        event.preventDefault();
      }} />
    </Popover>
  </div>;
}
