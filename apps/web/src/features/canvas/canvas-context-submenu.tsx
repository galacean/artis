import { useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { useLocale, localeDirection } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';

type CanvasContextSubmenuProps = {
  icon: ReactNode;
  label: string;
  panelLabel: string;
  disabled?: boolean;
  children: ReactNode;
}

export function CanvasContextSubmenu (props: CanvasContextSubmenuProps): React.JSX.Element {
  const rtl = localeDirection(useLocale()) === 'rtl';
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<'left' | 'right'>('right');

  const openSubmenu = (): void => {
    if (props.disabled) {
      return;
    }
    const bounds = wrapperRef.current?.getBoundingClientRect();

    if (bounds) {
      const panelWidth = panelRef.current?.offsetWidth || 180;

      setSide(rtl ? (bounds.left > panelWidth + 8 ? 'left' : 'right') : (window.innerWidth - bounds.right > panelWidth + 8 ? 'right' : 'left'));
    }
    setOpen(true);
  };

  const closeSubmenu = (restoreFocus = false): void => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === (rtl ? 'ArrowLeft' : 'ArrowRight') && event.target === triggerRef.current) {
      event.preventDefault();
      openSubmenu();
      requestAnimationFrame(() => {
        panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
      });
    } else if ((event.key === 'Escape' || (event.key === (rtl ? 'ArrowRight' : 'ArrowLeft') && event.target !== triggerRef.current)) && open) {
      event.preventDefault();
      event.stopPropagation();
      closeSubmenu(true);
    }
  };

  return (
    <div
      ref={wrapperRef}
      className={`canvas-context-submenu${open ? ' is-open' : ''}${side === 'left' ? ' opens-left' : ''}`}
      onMouseEnter={openSubmenu}
      onMouseLeave={() => {
        setOpen(false);
      }}
      onFocusCapture={openSubmenu}
      onKeyDown={handleKeyDown}
    >
      <button
        ref={triggerRef}
        type='button'
        role='menuitem'
        className='canvas-menu-item'
        disabled={props.disabled}
        aria-haspopup='menu'
        aria-expanded={open}
        onClick={openSubmenu}
      >
        <span className='canvas-menu-item-icon'>{props.icon}</span>
        <span>{props.label}</span>
        <span className='canvas-menu-item-trailing'><Icon name='chevron-right' size={13} /></span>
      </button>
      {open && <div ref={panelRef} className='canvas-context-submenu-panel' role='menu' aria-label={props.panelLabel}>
        {props.children}
      </div>}
    </div>
  );
}
