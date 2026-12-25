/**
 * Shared canvas paste entry point: first reuse the internal clipboard containing copied canvas root items;
 * otherwise read system clipboard images/videos and import them as local files.
 *
 * Share this logic between the empty-space Paste menu and Ctrl+V to keep their behavior consistent.
 */
import { fileImportKind } from '../../shared/canvas-drag-drop';
import type { CanvasImportKind } from '../../shared/canvas-drag-drop';
import { getClipboardIds, hasClipboard } from './canvas-clipboard';

/** Inject canvas operations from the caller to avoid a circular dependency on bridge types. */
export type CanvasPasteAdapter = {
  /** Duplicate canvas root items cached in the internal clipboard after selection and Ctrl+C. */
  duplicateInternalItems (rootIds: string[]): void;
  /** Import canvas assets (images/videos) as local files. */
  importAssetFile (kind: CanvasImportKind, file: File): void;
}

/**
 * Duplicate internal clipboard items; if empty, try importing images/videos from the system clipboard.
 *
 * @param adapter Canvas execution adapter
 */
export function pasteToCanvas (adapter: CanvasPasteAdapter): void {
  if (hasClipboard()) {
    const rootIds = getClipboardIds();

    if (rootIds.length > 0) {
      adapter.duplicateInternalItems(rootIds);
    }

    return;
  }
  void pasteFromSystemClipboard(adapter);
}

async function pasteFromSystemClipboard (adapter: CanvasPasteAdapter): Promise<void> {
  if (typeof navigator === 'undefined') {
    return;
  }
  const clipboard = navigator.clipboard;

  if (!clipboard || typeof clipboard.read !== 'function') {
    return;
  }
  let items: ClipboardItem[];

  try {
    items = await clipboard.read();
  } catch {
    // No clipboard read permission or readable content; return silently without interrupting the user.
    return;
  }
  for (const item of items) {
    const assetType = item.types.find(type => type.startsWith('image/') || type.startsWith('video/'));

    if (!assetType) {
      continue;
    }
    let blob: Blob;

    try {
      blob = await item.getType(assetType);
    } catch {
      continue;
    }
    const ext = assetType.split('/')[1] || 'png';
    const fileName = `clip-${Date.now()}.${ext}`;
    const file = new File([blob], fileName, { type: assetType });
    const kind = fileImportKind(file);

    if (!kind) {
      continue;
    }
    adapter.importAssetFile(kind, file);
  }
}
