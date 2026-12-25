import { LinkOutlined } from '@ant-design/icons';
import { Button, Dropdown, Tooltip } from 'antd';
import { useState } from 'react';
import type { ReactElement } from 'react';
import type { ElementStyleInspection } from '@galacean/design-system/element-editor';
import type { TailwindTokenCandidate } from '@galacean/design-system/html-style-authoring';
import { getTargetingPopupContainer } from './element-editor-popup';
import { designSpecKind } from './element-design-spec-utils';

const CUSTOM_ACTION = '__design_spec_custom__';

function DesignSpecOption ({ option, property, resolvedValue }: { option: TailwindTokenCandidate; property?: string; resolvedValue?: string }) {
  const kind = designSpecKind(property);
  const dynamic = /(?:var|calc|clamp|min|max)\(/.test(option.value);
  const previewValue = resolvedValue ?? (dynamic ? undefined : option.value);
  const label = kind === '阴影' ? '阴影样式' : dynamic ? resolvedValue ?? '随规范设置' : option.value;

  return <span className="artis-ds-ui-spec-option" aria-label={`${option.token} · ${label}`}>
    <span className="artis-spec-preview" aria-hidden="true" style={kind === '颜色' && previewValue ? { background: previewValue } : undefined}>
      {!previewValue ? <LinkOutlined /> : kind === '字体' || kind === '字号' || kind === '字重' ? <span style={{ fontFamily: kind === '字体' ? previewValue : undefined, fontWeight: kind === '字重' ? previewValue : undefined }}>Aa</span>
        : kind === '圆角' ? <i style={{ width: 22, height: 18, background: '#a9a3c0', borderRadius: previewValue }} />
          : kind === '阴影' ? <i style={{ width: 16, height: 14, background: '#fff', boxShadow: previewValue }} />
            : kind !== '颜色' ? <span className="artis-spec-spacing"><i style={{ width: previewValue }} /></span> : null}
    </span>
    <span className="artis-spec-name" title={option.token}>{option.token}</span>
    <small title={label}>{label}</small>
  </span>;
}

export function DesignSpecDropdown ({ options, property, current, currentValue, onChoose, onCustomize, onOpenChange, customizeDisabled = false, children }: {
  options: TailwindTokenCandidate[];
  property?: string;
  current?: TailwindTokenCandidate;
  currentValue?: string;
  onChoose?: (option: TailwindTokenCandidate) => void;
  onCustomize?: () => void;
  onOpenChange?: (open: boolean) => void;
  customizeDisabled?: boolean;
  children: ReactElement;
}) {
  const choices = Array.from(new Map([...(current ? [current] : []), ...options].map(option => [option.classToken, option])).values());

  return <Dropdown getPopupContainer={getTargetingPopupContainer} trigger={['click']} onOpenChange={onOpenChange} menu={{
    style: { maxHeight: 320, overflowY: 'auto' },
    selectedKeys: current ? [current.classToken] : [],
    items: [
      ...choices.map(option => ({ key: option.classToken, label: <DesignSpecOption option={option} property={property} resolvedValue={current?.classToken === option.classToken ? currentValue : undefined} />, disabled: !onChoose })),
      ...(onCustomize ? [{ key: CUSTOM_ACTION, label: '使用自定义值', disabled: customizeDisabled }] : []),
    ],
    onClick: ({ key }) => {
      if (key === CUSTOM_ACTION) {
        onCustomize?.();
      } else {
        const choice = choices.find(option => option.classToken === key);

        if (choice) {
          onChoose?.(choice);
        }
      }
    },
  }}>{children}</Dropdown>;
}

export function DesignSpecStatus ({ inspection, property, options = [], onChoose, onCustomize, customizeDisabled }: {
  inspection: ElementStyleInspection;
  property?: string;
  options?: TailwindTokenCandidate[];
  onChoose?: (option: TailwindTokenCandidate) => void;
  onCustomize?: () => void;
  customizeDisabled?: boolean;
}) {
  const current = inspection.token;
  const [hasBeenLinked, setHasBeenLinked] = useState(Boolean(current));
  const [open, setOpen] = useState(false);

  if (current && !hasBeenLinked) {
    setHasBeenLinked(true);
  }
  if (!current) {
    return hasBeenLinked ? <small className="artis-value-context">自定义</small> : null;
  }
  const description = `来自设计规范 ${current.token}。${inspection.resolved && inspection.computedValue ? `当前显示：${inspection.computedValue}。` : '规范值无法读取。'}当前设置：${current.value}。可更换规范，或确认使用自定义值后解除关联。`;

  return <Tooltip title={open ? undefined : description}>
    <span className="artis-spec-binding">
      <DesignSpecDropdown options={options} property={property} current={current} currentValue={inspection.resolved ? inspection.computedValue : undefined} onOpenChange={setOpen} onChoose={onChoose ? option => {
        setOpen(false);
        onChoose(option);
      } : undefined} onCustomize={onCustomize ? () => {
        setOpen(false);
        onCustomize();
      } : undefined} customizeDisabled={customizeDisabled}>
        <Button className="artis-spec-status" type="link" size="small" icon={<LinkOutlined />} aria-label={`已关联规范 ${current.token}，更换或改为自定义`}>
          <span>已关联规范 · {current.token}</span>
        </Button>
      </DesignSpecDropdown>
    </span>
  </Tooltip>;
}
