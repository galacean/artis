import { Button, Tooltip } from 'antd';
import { useState } from 'react';
import type { TailwindTokenCandidate } from '@galacean/design-system/html-style-authoring';
import { DesignSpecDropdown } from './element-design-spec';
import { designSpecKind } from './element-design-spec-utils';

export function ElementValueSuggestions ({
  tokens,
  onChoose,
  property,
  label,
}: {
  tokens: TailwindTokenCandidate[];
  onChoose?: (token: TailwindTokenCandidate) => void;
  property?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);

  if (!tokens.length) {
    return null;
  }

  return (
    <Tooltip title={open ? undefined : `为${label ?? designSpecKind(property)}选择设计规范`}>
      <span style={{ display: 'inline-flex' }}>
        <DesignSpecDropdown options={tokens} property={property} onOpenChange={setOpen} onChoose={onChoose ? token => {
          setOpen(false);
          onChoose(token);
        } : undefined}>
          <Button className="artis-html-spec-picker" aria-label="选择设计规范" type="text" size="small" disabled={onChoose ? undefined : true}>
            规范
          </Button>
        </DesignSpecDropdown>
      </span>
    </Tooltip>
  );
}
