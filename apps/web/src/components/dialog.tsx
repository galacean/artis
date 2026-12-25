import type {
  ComponentPropsWithoutRef,
  FormEventHandler,
  MouseEvent,
  ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { translate as t, useLocale } from '../shared/i18n/react';
import './dialog.css';
import { Icon } from './icon';
import { useUIDismissible } from './ui/use-ui-dismissible';

function joinClassNames (...classNames: (string | false | null | undefined)[]): string | undefined {
  return classNames.filter(Boolean).join(' ') || undefined;
}

type DialogTag = 'div' | 'form'
type DialogLayout = 'default' | 'sectioned'

export interface DialogProps {
  children: ReactNode;
  onClose?: () => void;
  className?: string;
  backdropClassName?: string;
  includeChromeClassName?: boolean;
  id?: string;
  role?: 'dialog' | 'alertdialog';
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  layout?: DialogLayout;
  as?: DialogTag;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  [key: `data-${string}`]: string | number | undefined;
}

type DialogSectionProps = ComponentPropsWithoutRef<'div'>
type DialogHeadingProps = ComponentPropsWithoutRef<'h2'>
type DialogDescriptionProps = ComponentPropsWithoutRef<'p'>

/**
 * Shared modal scaffold. Renders a fixed backdrop + centered panel; the panel
 * sits on a portal at document.body so it never clips under overflow/z-index
 * scopes. Backdrop click and Escape close when enabled, and the panel stops
 * click propagation so it never accidentally triggers the backdrop's close.
 */
export function Dialog ({
  children,
  onClose,
  className,
  backdropClassName,
  includeChromeClassName = true,
  id,
  role = 'dialog',
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  closeOnBackdrop = true,
  closeOnEscape = false,
  layout = 'default',
  as = 'div',
  onSubmit,
  ...dataAttributes
}: DialogProps): React.JSX.Element {
  useLocale();
  useUIDismissible({
    open: Boolean(onClose && closeOnEscape),
    onDismiss: () => onClose?.(),
    outsideEvent: false,
    escapeTarget: 'window',
    escapeCapture: true,
    stopEscapePropagation: 'immediate',
  });

  const sharedProps = {
    id,
    className: joinClassNames(
      includeChromeClassName ? 'modal' : undefined,
      includeChromeClassName && layout === 'sectioned' ? 'modal-sectioned' : undefined,
      className,
    ),
    onClick: (event: MouseEvent<HTMLElement>): void => {
      event.stopPropagation();
    },
    role,
    'aria-modal': 'true' as const,
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledBy,
    'aria-describedby': ariaDescribedBy,
    ...dataAttributes,
  };

  const dialog = (
    <div
      className={joinClassNames(
        includeChromeClassName ? 'modal-backdrop' : undefined,
        backdropClassName,
      )}
      onClick={closeOnBackdrop ? onClose : undefined}
      role='presentation'
    >
      {as === 'form' ? (
        <form {...sharedProps} onSubmit={onSubmit}>
          {children}
        </form>
      ) : (
        <div {...sharedProps}>{children}</div>
      )}
    </div>
  );

  if (typeof document === 'undefined') {
    return dialog;
  }

  return createPortal(dialog, document.body);
}

export function DialogHeader ({ className, ...props }: DialogSectionProps): React.JSX.Element {
  useLocale();

  return <div className={joinClassNames('modal-header', className)} {...props} />;
}

export function DialogBody ({ className, ...props }: DialogSectionProps): React.JSX.Element {
  useLocale();

  return <div className={joinClassNames('modal-body', className)} {...props} />;
}

export function DialogFooter ({ className, ...props }: DialogSectionProps): React.JSX.Element {
  useLocale();

  return <div className={joinClassNames('modal-footer', className)} {...props} />;
}

export function DialogTitle ({ className, ...props }: DialogHeadingProps): React.JSX.Element {
  useLocale();

  return <h2 className={joinClassNames('modal-title', className)} {...props} />;
}

export function DialogDescription ({ className, ...props }: DialogDescriptionProps): React.JSX.Element {
  useLocale();

  return <p className={joinClassNames('modal-description', className)} {...props} />;
}

export interface ModalCloseButtonProps {
  onClose: () => void;
  /** Label / tooltip text; defaults to "Close". */
  ariaLabel?: string;
  /** Receive focus after mounting. */
  autoFocus?: boolean;
  /** Disabled state, for example to prevent accidental closure during uploads. */
  disabled?: boolean;
  className?: string;
}

/**
 * Shared close button at the inline end of dialogs / drawers / overlays (top right in LTR, top left in RTL). Reuses the shared <Icon name="close"> glyph and
 * `.modal-close-button` appearance: a 28px circular icon button with hover / active feedback.
 *
 * Defaults to position: absolute; top: 14px; inset-inline-end: 14px; the host container must be positioned
 * ancestor（.modal / .settings-panel / .canvas-info-panel /
 * .canvas-export-dialog are already positioned; add position: relative for new hosts).
 */
export function ModalCloseButton ({
  onClose,
  ariaLabel = t('common:dialog.close'),
  autoFocus = false,
  disabled = false,
  className,
}: ModalCloseButtonProps): React.JSX.Element {
  useLocale();

  return (
    <button
      type='button'
      title={ariaLabel}
      aria-label={ariaLabel}
      className={joinClassNames('modal-close-button', className)}
      onClick={onClose}
      autoFocus={autoFocus}
      disabled={disabled}
    >
      <Icon name='close' />
    </button>
  );
}
