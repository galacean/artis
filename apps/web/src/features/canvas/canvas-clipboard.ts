/**
 * Internal clipboard: cache copied root item IDs and their summary.
 * Store plain data without accessing Artis. Execute item.duplicate through a command when pasting.
 */

type ClipboardState = {
  rootIds: string[];
}

let internalClipboard: ClipboardState | null = null;

/** Cache the selected root item IDs. */
export function copyToClipboard (rootIds: string[]): void {
  internalClipboard = { rootIds: [...rootIds] };
}

/** Whether the internal clipboard contains data. */
export function hasClipboard (): boolean {
  return internalClipboard !== null && internalClipboard.rootIds.length > 0;
}

/** Read a copy of the root IDs cached in the internal clipboard. */
export function getClipboardIds (): string[] {
  return internalClipboard ? [...internalClipboard.rootIds] : [];
}

/** Clear the internal clipboard. */
export function clearClipboard (): void {
  internalClipboard = null;
}

/** Check whether the event target is an input/editing region, where keyboard shortcuts must not be intercepted. */
export function isEditableTarget (target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;

  if (!el) {
    return false;
  }
  const tag = el.tagName.toLowerCase();

  return tag === 'input' || tag === 'textarea' || el.isContentEditable;
}
