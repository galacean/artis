import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { translate as t, useLocale } from '../shared/i18n/react';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from './dialog';

interface ConfirmDialogProps {
  /** Alert title. Reuse the shared `modal-confirm` shape from the Dialog. */
  title: ReactNode;
  /** Body copy. Kept short — long copy wraps the description line. */
  description: ReactNode;
  /** Primary action label. Defaults to Delete for the destructive case. */
  confirmText?: string;
  /** Cancel label. Defaults to Cancel. */
  cancelText?: string;
  /** Reduces the confirm button to the danger style. Default true. */
  danger?: boolean;
  /** Disables both actions while the side effect is in flight. */
  busy?: boolean;
  /** Renders `data-testid` on the dialog panel for tests. */
  testId?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Generic destructive confirmation. Built on the shared Dialog using the
 * `modal-confirm` alertdialog shape, portaled to <body>, with a cancel button
 * first and the primary action second. Escape and backdrop both cancel so a
 * missed click never confirms a delete.
 */
export function ConfirmDialog ({
  title,
  description,
  confirmText = t('common:confirmDialog.delete'),
  cancelText = t('common:confirmDialog.cancel'),
  danger = true,
  busy = false,
  testId,
  onCancel,
  onConfirm,
}: ConfirmDialogProps): React.JSX.Element {
  useLocale();
  const titleId = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Focus the primary action on open; Escape and backdrop still cancel, so
    // the user can always back out without committing a destructive change.
    confirmRef.current?.focus();
  }, []);

  return (
    <Dialog
      className='modal-confirm'
      role='alertdialog'
      onClose={onCancel}
      closeOnEscape
      ariaLabelledBy={titleId}
      data-testid={testId}
    >
      <DialogTitle id={titleId}>{title}</DialogTitle>
      <DialogDescription>{description}</DialogDescription>
      <DialogFooter className='row'>
        <button
          type='button'
          className='secondary-button'
          onClick={onCancel}
          disabled={busy}
        >
          {cancelText}
        </button>
        <button
          ref={confirmRef}
          type='button'
          className={`primary-button${danger ? ' is-danger' : ''}`}
          onClick={onConfirm}
          disabled={busy}
        >
          {confirmText}
        </button>
      </DialogFooter>
    </Dialog>
  );
}
