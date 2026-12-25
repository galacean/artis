import { Radio, Tooltip } from 'antd';
import type { ReactNode } from 'react';
import { styleOptionDescription } from './element-style-option-description';

export function ElementIconRadio ({ label, property = '', options, value, onChange, onInteractionEnd, renderIcon }: {
  label: string;
  property?: string;
  options: { label: string; value: string }[];
  value?: string | number | null;
  onChange: (value: string) => void;
  onInteractionEnd: () => void;
  renderIcon: (value: string) => ReactNode;
}) {
  return <div className="artis-ds-ui-html-style-icon-options" role="radiogroup" aria-label={label}>
    <Radio.Group value={value} onChange={event => {
      onChange(String(event.target.value));
      onInteractionEnd();
    }}>
      {options.map(option => <Tooltip key={option.value} title={styleOptionDescription(property, option.value) ?? option.label} trigger={['hover', 'focus']}>
        <Radio.Button aria-label={option.label} title={styleOptionDescription(property, option.value)} value={option.value}>
          <span className="artis-html-option-content">{renderIcon(option.value)}<span>{option.label}</span></span>
        </Radio.Button>
      </Tooltip>)}
    </Radio.Group>
  </div>;
}
