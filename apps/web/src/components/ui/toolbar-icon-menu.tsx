import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icon';
import type { IconName } from '../icon';
import { useUIDismissible } from './use-ui-dismissible';

export type ToolbarIconMenuOption = {
  value: string;
  label: string;
  icon: IconName;
  tooltip?: string;
}

export type ToolbarIconMenuProps = {
  value: string;
  options: readonly ToolbarIconMenuOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
}

/** Compact icon trigger with a titled, icon-led menu for toolbar choices. */
export function ToolbarIconMenu ({ value, options, onChange, ariaLabel, disabled = false, className = '' }: ToolbarIconMenuProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const wasOpenRef = useRef(false);
  const selected = options.find(option => option.value === value);

  useUIDismissible({
    open,
    onDismiss: () => setOpen(false),
    insideRefs: [rootRef],
    outsideEvent: 'mousedown',
    escapeCapture: false,
    stopEscapePropagation: true,
    returnFocusRef: triggerRef,
  });

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const selectedIndex = Math.max(0, options.findIndex(option => option.value === value));

      optionRefs.current[selectedIndex]?.focus();
    }
    wasOpenRef.current = open;
  }, [open, options, value]);

  return (
    <div ref={rootRef} className={`composer-avatar-menu toolbar-icon-menu${className ? ` ${className}` : ''}`}>
      <button
        ref={triggerRef}
        type='button'
        className={`avatar-agent-trigger${open ? ' is-active' : ''}`}
        aria-label={`${ariaLabel}：${selected?.label ?? ''}`}
        aria-haspopup='menu'
        aria-expanded={open}
        title={selected?.tooltip ?? selected?.label ?? ariaLabel}
        data-tooltip={`${ariaLabel}：${selected?.tooltip ?? selected?.label ?? ''}`}
        data-tooltip-pos='top'
        disabled={disabled}
        onClick={() => setOpen(current => !current)}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Icon name={selected?.icon ?? options[0].icon} size={16} />
        <span className='avatar-trigger-more' aria-hidden='true' />
      </button>
      {open && <div className='avatar-popover toolbar-icon-menu-popover' role='menu' aria-label={ariaLabel} onKeyDown={event => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
          return;
        }
        event.preventDefault();
        const activeIndex = optionRefs.current.indexOf(document.activeElement as HTMLButtonElement);
        const nextIndex = event.key === 'ArrowDown'
          ? (activeIndex + 1 + options.length) % options.length
          : (activeIndex - 1 + options.length) % options.length;

        optionRefs.current[nextIndex]?.focus();
      }}>
        {options.map((option, index) => {
          const active = option.value === value;

          return (
            <button
              key={option.value}
              ref={node => {
                optionRefs.current[index] = node;
              }}
              type='button'
              role='menuitemradio'
              aria-checked={active}
              aria-label={option.label}
              title={option.tooltip ?? option.label}
              className={`avatar-item${active ? ' is-active' : ''}`}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
                window.setTimeout(() => triggerRef.current?.focus(), 0);
              }}
            >
              <span className='avatar-item-icon'><Icon name={option.icon} /></span>
              <span>{option.label}</span>
              {active && <Icon name='check' className='avatar-item-check' />}
            </button>
          );
        })}
      </div>}
    </div>
  );
}
