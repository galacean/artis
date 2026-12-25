import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ToolbarButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'type'> & {
  /** Accessible name; also the default tooltip text when no separate tooltip is supplied. */
  label: string;
  /** Custom tooltip text; pass an empty string to disable the tooltip. */
  tooltip?: string;
  tooltipPosition?: 'top' | 'right';
  active?: boolean;
  hasMore?: boolean;
  children: ReactNode;
}

/** Canvas floating toolbar icon button with shared tooltip, active state, and submenu indicator behavior. */
export function ToolbarButton ({ label, tooltip = label, tooltipPosition, active = false, hasMore = false, className = '', children, ...buttonProps }: ToolbarButtonProps): React.JSX.Element {
  const classes = ['ui-toolbar-button', active && 'is-active', hasMore && 'has-more', className]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      {...buttonProps}
      type='button'
      className={classes}
      aria-label={label}
      data-tooltip={tooltip || undefined}
      data-tooltip-pos={tooltipPosition}
    >
      {children}
      {hasMore && <span className='ui-toolbar-button-more' aria-hidden='true' />}
    </button>
  );
}
