/**
 * Artis rich-text editing mode adapter:
 * encapsulates canvas rich-text selection reads, editing-mode event bindings, and selection/base-property update dispatch,
 * decoupling low-level RichTextEditMode details from use-artis-canvas-bridge.
 */
import {
  ArtisItemType,
  RichTextComponent,
  RichTextEditMode,
  buildRichTextBasePatch,
  formatRichTextSelection,
  underlineFollowsFontColor,
} from '@galacean/artis';
import type { Artis } from '@galacean/artis';
import type { RichTextSelectionState } from '../canvas-text-style-utils';

export function getSelectedRichTextMode (artis: Artis | undefined, itemId: string): RichTextEditMode | undefined {
  const mode = artis?.editor2D.getActiveEditMode();

  if (artis && mode instanceof RichTextEditMode && mode.hasSelection && mode.editingItem?.getInstanceId() === artis.item.toVfxItemId(itemId)) {
    return mode;
  }
}

export function readRichTextSelectionState (
  artis: Artis,
  selectedIds: readonly string[],
): RichTextSelectionState | undefined {
  const [itemId] = selectedIds;
  const item = itemId && selectedIds.length === 1 ? artis.item.findPlayerItemById(itemId) : undefined;
  const component = item?.getComponent(RichTextComponent);
  const model = component && artis.item.getArtisItem(itemId);

  if (!component || model?.type !== ArtisItemType.RICH_TEXT) {
    return undefined;
  }
  component.ensureLayout();
  const area = getSelectedRichTextMode(artis, itemId)?.session.textAreaElement;
  const runs = component.processedTextOptions.filter(run => {
    if (!area || run.textOffset === undefined) {
      return run.text.length > 0;
    }

    return run.textOffset - Number(run.isNewLine) < area.selectionEnd
      && run.textOffset + run.text.length > area.selectionStart;
  });

  return {
    runs,
    hasRange: Boolean(area),
    underlineFollowsFont: underlineFollowsFontColor(model.property, area && { start: area.selectionStart, end: area.selectionEnd }),
  };
}

export function bindRichTextSelectionEvents (
  artis: Artis,
  onSelectionChange: () => void,
): () => void {
  let richTextArea: HTMLTextAreaElement | undefined;
  let disposed = false;

  const detachArea = (): void => {
    richTextArea?.removeEventListener('select', onSelectionChange);
    richTextArea?.removeEventListener('selectionchange', onSelectionChange);
    richTextArea = undefined;
  };

  const stopRichTextMode = artis.editor2D.on('editmodechange', mode => {
    if (disposed) {
      return;
    }
    const nextArea = mode instanceof RichTextEditMode ? mode.session.textAreaElement : undefined;

    if (nextArea === richTextArea) {
      return;
    }
    detachArea();
    nextArea?.addEventListener('select', onSelectionChange);
    nextArea?.addEventListener('selectionchange', onSelectionChange);
    richTextArea = nextArea;
    onSelectionChange();
  });

  return () => {
    disposed = true;
    stopRichTextMode();
    detachArea();
  };
}

export function applyCanvasTextPropertyUpdate (
  artis: Artis,
  itemId: string,
  property: Record<string, unknown>,
): void {
  const mode = getSelectedRichTextMode(artis, itemId);
  const item = artis.item.getArtisItem(itemId);

  if (mode && item?.type === ArtisItemType.RICH_TEXT) {
    formatRichTextSelection(mode, item.property, property);

    return;
  }
  const patch = item?.type === ArtisItemType.RICH_TEXT ? buildRichTextBasePatch(item.property, property) : property;

  artis.command.execute('item.updateProperty', { itemId, property: patch });
}

export function canSetCanvasFontFamily (artis: Artis, itemId: string): boolean {
  return !getSelectedRichTextMode(artis, itemId);
}
