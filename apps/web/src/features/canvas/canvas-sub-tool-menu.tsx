/**
 * Subtool menu: a compact trigger with a bottom-right triangle; open on hover or toggle on click.
 *
 * - hover mode: open on pointer entry and close after a delay on exit; stay open while a panel control has focus;
 * - click mode: toggle on click, close on outside clicks or Esc, and protect nested portal menus;
 * - positioning: support normal relative positioning, fitViewport positioning, and floating portal overlays.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ToolbarButton, useUIDismissible } from '../../components/ui';
import { useCanvasEscapeVersion } from './canvas-escape-manager';
import {
  computeFittedMenuPosition,
  computeFloatingMenuPosition,
  hasControlledDescendant,
} from './sub-tool-menu-positioning';

type SubToolMenuPlacement = 'bottom' | 'top'

export type SubToolMenuProps = {
  /** Display-only trigger contents, such as the current alignment icon or stroke swatch; not interactive. */
  trigger: ReactNode;
  /** Accessible trigger label / tooltip. */
  label: string;
  /** Panel contents, with controls supplied by the caller. */
  children: ReactNode;
  /** Direction in which the panel opens relative to the trigger. */
  placement?: SubToolMenuPlacement;
  /** Open above or below the button, constrained to the viewport. */
  fitViewport?: boolean;
  /** Render the overlay through a portal to avoid scroll-container clipping. */
  floating?: boolean;
  /** Whether the trigger is disabled. */
  disabled?: boolean;
  /** Open on hover (default, close on exit) or click (toggle, close on outside clicks/Esc, no hover behavior). */
  openMode?: 'hover' | 'click';
  closeOnSelect?: boolean;
}

export function SubToolMenu ({ trigger, label, children, placement = 'bottom', fitViewport, floating = false, disabled, openMode = 'hover', closeOnSelect = false }: SubToolMenuProps): React.JSX.Element {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const escapeVersion = useCanvasEscapeVersion();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | undefined>(undefined);

  const clearCloseTimer = (): void => {
    if (closeTimerRef.current !== undefined) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = undefined;
    }
  };

  // Delay closing so the pointer can cross the 6px gap between trigger and panel without accidental dismissal.
  // Do not close on hover exit in click mode; preserve the original behavior of closing only on outside clicks / Esc.
  const scheduleClose = (): void => {
    if (openMode !== 'hover') {
      return;
    }
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      const node = wrapperRef.current;

      // Keep the panel open while a control inside has focus, such as a native color picker.
      if (node?.contains(document.activeElement)) {
        return;
      }
      setOpen(false);
    }, 160);
  };

  useEffect(() => clearCloseTimer, []);

  useEffect(() => {
    setOpen(false);
  }, [escapeVersion]);

  const useFittedLayout = !floating && placement === 'top' && Boolean(fitViewport);

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    const panel = panelRef.current;

    if (!open || !wrapper || !panel || (!floating && !useFittedLayout)) {
      return;
    }
    const positionPanel = (): void => {
      const anchor = wrapper.getBoundingClientRect();

      if (floating) {
        const rect = panel.getBoundingClientRect();
        const pos = computeFloatingMenuPosition(
          anchor,
          { width: rect.width, height: rect.height },
          { width: window.innerWidth, height: window.innerHeight },
        );

        panel.style.left = `${pos.left}px`;
        panel.style.top = pos.top === 'auto' ? 'auto' : `${pos.top}px`;
        panel.style.bottom = pos.bottom === 'auto' ? 'auto' : `${pos.bottom}px`;
        panel.style.maxHeight = `${pos.maxHeight}px`;

        return;
      }

      const pos = computeFittedMenuPosition(
        anchor,
        {
          width: panel.getBoundingClientRect().width,
          height: panel.scrollHeight + panel.offsetHeight - panel.clientHeight,
        },
        {
          width: document.documentElement.clientWidth,
          height: document.documentElement.clientHeight,
        },
      );

      panel.style.left = `${pos.left}px`;
      panel.style.top = `${pos.top}px`;
    };

    positionPanel();
    window.addEventListener('resize', positionPanel);
    if (floating) {
      window.addEventListener('scroll', positionPanel, true);
    }
    const observer = !floating && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(positionPanel) : undefined;

    if (panel.firstElementChild) {
      observer?.observe(panel.firstElementChild);
    }

    return () => {
      window.removeEventListener('resize', positionPanel);
      if (floating) {
        window.removeEventListener('scroll', positionPanel, true);
      }
      observer?.disconnect();
      panel.style.left = '';
      panel.style.top = '';
      panel.style.bottom = '';
      panel.style.maxHeight = '';
    };
  }, [open, floating, useFittedLayout]);

  useUIDismissible({
    open: open && openMode === 'click',
    onDismiss: () => setOpen(false),
    insideRefs: [wrapperRef, panelRef],
    outsideEvent: 'mousedown',
    escapeTarget: false,
    allowOutsideDismiss: event => {
      const menu = (event.target as Element).closest?.('.ui-select-menu[id], .canvas-sub-tool-panel[id]');

      return !menu || !hasControlledDescendant([wrapperRef.current, panelRef.current], menu.id);
    },
  });

  const panel = open && (
    <div id={panelId} ref={panelRef} className={`canvas-sub-tool-panel canvas-sub-tool-panel-${placement}${useFittedLayout ? ' canvas-sub-tool-panel-fit' : ''}${floating ? ' canvas-sub-tool-panel-floating' : ''}`} role='menu' aria-label={label} onClick={event => {
      if (closeOnSelect && (event.target as Element).closest('button:not(:disabled)')) {
        setOpen(false);
        wrapperRef.current?.querySelector<HTMLButtonElement>(':scope > button')?.focus();
      }
    }} onPointerDown={event => {
      event.stopPropagation();
    }}>
      {children}
    </div>
  );

  return (
    <div
      ref={wrapperRef}
      className={`canvas-sub-tool${open ? ' is-open' : ''}`}
      onMouseEnter={() => {
        if (!disabled && openMode === 'hover') {
          clearCloseTimer(); setOpen(true);
        }
      }}
      onMouseLeave={scheduleClose}
    >
      <ToolbarButton
        label={label}
        active={open}
        hasMore
        aria-haspopup='menu'
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        disabled={disabled}
        onClick={() => {
          if (openMode === 'click') {
            setOpen(value => !value);
          } else {
            setOpen(true);
          }
        }}
      >
        {trigger}
      </ToolbarButton>
      {panel && (floating ? createPortal(panel, document.body) : panel)}
    </div>
  );
}
