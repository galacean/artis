import { useCallback, useEffect, useLayoutEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icon';
import { useUIDismissible } from './use-ui-dismissible';
import type { IconName } from '../icon';

export type UISelectOption = {
  value: string;
  label: string;
  lang?: string;
  description?: string;
  icon?: IconName;
  disabled?: boolean;
}

export type UISelectVariant = 'toolbar' | 'field' | 'pill'
export type UISelectSize = 'sm' | 'md' | 'lg'

export type UISelectProps = {
  value: string;
  options: readonly UISelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  /** `toolbar` preserves the canvas toolbar DOM and styles; `field` / `pill` use portal overlays to avoid scroll-container clipping. */
  variant?: UISelectVariant;
  size?: UISelectSize;
  id?: string;
  ariaLabelledBy?: string;
  title?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  leadingIcon?: IconName;
  /** Close signal for external Escape handling, route changes, and similar cases. */
  dismissSignal?: number;
  /** Connect the compact trigger to the caller-provided search/preview popover. */
  onTriggerClick?: (trigger: HTMLButtonElement) => void;
  onDismiss?: () => void;
  expanded?: boolean;
  popupRole?: 'listbox' | 'dialog';
}

type MenuPosition = { left?: number; right?: number; top?: number; bottom?: number; minWidth: number; maxWidth: number; maxHeight: number }

const MENU_GAP = 6;
const VIEWPORT_MARGIN = 8;

function computeMenuPosition (trigger: HTMLElement): MenuPosition {
  const rect = trigger.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - VIEWPORT_MARGIN - MENU_GAP;
  const above = rect.top - VIEWPORT_MARGIN - MENU_GAP;
  const openUp = below < 200 && above > below;
  const rtl = window.getComputedStyle(trigger).direction === 'rtl';

  return {
    left: rtl ? undefined : rect.left,
    right: rtl ? window.innerWidth - rect.right : undefined,
    top: openUp ? undefined : rect.bottom + MENU_GAP,
    bottom: openUp ? window.innerHeight - rect.top + MENU_GAP : undefined,
    minWidth: rect.width,
    maxWidth: Math.max(rect.width, rtl ? rect.right - VIEWPORT_MARGIN : window.innerWidth - rect.left - VIEWPORT_MARGIN),
    maxHeight: Math.min(320, Math.max(120, openUp ? above : below)),
  };
}

/** Base dropdown selector: centralizes keyboard navigation, external close signals, and overlay positioning; variant / size control appearance. */
export function UISelect ({ value, options, onChange, ariaLabel, variant = 'toolbar', size = 'md', id, ariaLabelledBy, title, placeholder, disabled = false, className = '', leadingIcon, dismissSignal, onTriggerClick, onDismiss, expanded, popupRole = 'listbox' }: UISelectProps): React.JSX.Element {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<MenuPosition>();
  const ref = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const wasOpenRef = useRef(false);
  const floating = variant !== 'toolbar';
  const prefix = floating ? 'ui-select' : 'ui-toolbar-select';
  const selected = options.find(option => option.value === value);
  const label = selected?.label ?? placeholder ?? value;
  const triggerIcon = leadingIcon ?? (floating ? selected?.icon : undefined);

  const focusOption = (index: number): void => {
    if (options.length === 0) {
      return;
    }
    const nextIndex = (index + options.length) % options.length;

    optionRefs.current[nextIndex]?.focus();
  };

  const closeAndFocusTrigger = (): void => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const updatePosition = useCallback(() => {
    if (triggerRef.current) {
      setPosition(computeMenuPosition(triggerRef.current));
    }
  }, []);

  useLayoutEffect(() => {
    if (open && floating) {
      updatePosition();
    }
  }, [open, floating, updatePosition]);

  useUIDismissible({ open, onDismiss: () => setOpen(false), insideRefs: [ref, menuRef], outsideEvent: 'mousedown', escapeTarget: false });

  useEffect(() => {
    if (!open) {
      return;
    }
    if (floating) {
      window.addEventListener('resize', updatePosition);
      window.addEventListener('scroll', updatePosition, true);
    }

    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, floating, updatePosition]);

  useEffect(() => {
    setOpen(false);
  }, [dismissSignal]);

  const menuVisible = open && (!floating || position !== undefined);

  useEffect(() => {
    if (menuVisible && !wasOpenRef.current && !onTriggerClick) {
      if (options.length > 0) {
        const selectedIndex = Math.max(0, options.findIndex(option => option.value === value));

        optionRefs.current[selectedIndex]?.focus();
      }
    }
    wasOpenRef.current = menuVisible;
  }, [menuVisible, options, value, onTriggerClick]);

  const menu = menuVisible && (
    <div
      ref={menuRef}
      id={menuId}
      className={floating ? 'ui-select-menu' : 'ui-toolbar-select-menu canvas-sub-tool-panel'}
      style={floating && position ? { position: 'fixed', left: position.left, right: position.right, top: position.top, bottom: position.bottom, minWidth: position.minWidth, maxWidth: position.maxWidth, maxHeight: position.maxHeight } satisfies CSSProperties : undefined}
      role='listbox'
      aria-label={ariaLabel}
      onPointerDown={event => {
        event.stopPropagation();
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closeAndFocusTrigger();

          return;
        }
        if (event.key === 'Tab') {
          setOpen(false);

          return;
        }
        if (options.length === 0) {
          return;
        }
        const activeIndex = optionRefs.current.indexOf(document.activeElement as HTMLButtonElement);

        if (event.key === 'ArrowDown') {
          event.preventDefault();
          focusOption(activeIndex < 0 ? 0 : activeIndex + 1);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          focusOption(activeIndex < 0 ? options.length - 1 : activeIndex - 1);
        } else if (event.key === 'Home') {
          event.preventDefault();
          focusOption(0);
        } else if (event.key === 'End') {
          event.preventDefault();
          focusOption(options.length - 1);
        }
      }}
    >
      {options.map(option => (
        <button
          key={option.value}
          type='button'
          ref={node => {
            optionRefs.current[options.indexOf(option)] = node;
          }}
          className={`${prefix}-option${option.value === value ? ' is-selected' : ''}`}
          role='option' lang={option.lang}
          aria-selected={option.value === value}
          aria-label={option.label}
          title={option.label}
          disabled={option.disabled}
          onClick={() => {
            onChange(option.value);
            closeAndFocusTrigger();
          }}
        >
          {floating
            ? <>
              {option.icon && <Icon className='ui-select-option-icon' name={option.icon} size={16} />}
              <span className='ui-select-option-copy'>
                <span className='ui-select-option-label'><bdi>{option.label}</bdi></span>
                {option.description && <span className='ui-select-option-description'><bdi>{option.description}</bdi></span>}
              </span>
              {option.value === value && <Icon className='ui-select-option-check' name='check' size={14} />}
            </>
            : <bdi>{option.label}</bdi>}
        </button>
      ))}
    </div>
  );

  return (
    <span ref={ref} className={`${prefix}-wrap${floating ? ` ui-select-wrap--${variant}` : ''}`}>
      <button
        type='button'
        ref={triggerRef}
        id={id}
        className={`${prefix}${floating ? ` ui-select--${variant} ui-select--${size}` : ''}${className ? ` ${className}` : ''}`}
        aria-label={ariaLabelledBy ? undefined : ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-controls={menuVisible ? menuId : undefined}
        aria-haspopup={popupRole}
        aria-expanded={expanded ?? open}
        title={title}
        disabled={disabled}
        onClick={event => {
          if (onTriggerClick) {
            onTriggerClick(event.currentTarget);

            return;
          }
          setOpen(current => !current);
        }}
        onKeyDown={event => {
          if (event.key === 'Escape' && (open || expanded)) {
            event.preventDefault();
            if (onDismiss) {
              onDismiss();
              triggerRef.current?.focus();
            } else {
              closeAndFocusTrigger();
            }
          } else if (!onTriggerClick && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {triggerIcon && <Icon className={`${prefix}-leading-icon`} name={triggerIcon} size={14} />}
        <span className={`${prefix}-label`}>{label}</span>
        <span className={`${prefix}-caret`} aria-hidden='true'><Icon name='chevron-down' size={12} /></span>
      </button>
      {menu && (floating ? createPortal(menu, document.body) : menu)}
    </span>
  );
}
