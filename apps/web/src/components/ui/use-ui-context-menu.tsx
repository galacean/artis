import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useUIDismissible } from './use-ui-dismissible';

type UIContextMenuPosition = { x: number; y: number }

export type UIContextMenuController = {
  onContextMenu: (event: MouseEvent<HTMLElement>) => void;
  close: () => void;
  renderMenu: (children: ReactNode, className?: string) => ReactNode;
}

/** Provide a context menu positioned at the mouse coordinates and rendered in a portal for any element. */
export function useUIContextMenu (): UIContextMenuController {
  const [position, setPosition] = useState<UIContextMenuPosition | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setPosition(null), []);
  const onContextMenu = useCallback((event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    setPosition({ x: event.clientX, y: event.clientY });
  }, []);

  useUIDismissible({ open: position !== null, onDismiss: close, insideRefs: [menuRef] });

  useLayoutEffect(() => {
    const menuRect = menuRef.current?.getBoundingClientRect();

    if (!position || !menuRect) {
      return;
    }

    const x = Math.max(8, Math.min(position.x, window.innerWidth - menuRect.width - 8));
    const y = Math.max(8, Math.min(position.y, window.innerHeight - menuRect.height - 8));

    if (x !== position.x || y !== position.y) {
      setPosition({ x, y });
    }
  }, [position]);

  const renderMenu = useCallback((children: ReactNode, className = '') => {
    if (!position) {
      return null;
    }

    return createPortal(
      <div
        ref={menuRef}
        className={`ui-context-menu${className ? ` ${className}` : ''}`}
        role='menu'
        style={{ left: position.x, top: position.y }}
        onContextMenu={event => {
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        {children}
      </div>,
      document.body,
    );
  }, [position]);

  return { onContextMenu, close, renderMenu };
}
