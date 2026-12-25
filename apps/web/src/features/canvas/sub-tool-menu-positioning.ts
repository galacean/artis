/**
 * Pure SubToolMenu geometry positioning and nested portal ownership helpers.
 */

export const SUB_TOOL_PANEL_GAP = 6;
export const SUB_TOOL_VIEWPORT_MARGIN = 8;

export type AnchorRect = {
  left: number;
  top: number;
  bottom: number;
  width: number;
};

export type PanelSize = {
  width: number;
  height: number;
};

export type ViewportSize = {
  width: number;
  height: number;
};

export type FloatingMenuPosition = {
  left: number;
  top: number | 'auto';
  bottom: number | 'auto';
  maxHeight: number;
};

export type FittedMenuPosition = {
  left: number;
  top: number;
};

export function computeFloatingMenuPosition (
  anchor: AnchorRect,
  panel: PanelSize,
  viewport: ViewportSize,
): FloatingMenuPosition {
  const below = viewport.height - anchor.bottom - SUB_TOOL_VIEWPORT_MARGIN - SUB_TOOL_PANEL_GAP;
  const above = anchor.top - SUB_TOOL_VIEWPORT_MARGIN - SUB_TOOL_PANEL_GAP;
  const openAbove = panel.height > below && above > below;

  return {
    left: Math.max(SUB_TOOL_VIEWPORT_MARGIN, Math.min(anchor.left, viewport.width - SUB_TOOL_VIEWPORT_MARGIN - panel.width)),
    top: openAbove ? 'auto' : anchor.bottom + SUB_TOOL_PANEL_GAP,
    bottom: openAbove ? viewport.height - anchor.top + SUB_TOOL_PANEL_GAP : 'auto',
    maxHeight: Math.max(0, openAbove ? above : below),
  };
}

export function computeFittedMenuPosition (
  anchor: AnchorRect,
  panel: PanelSize,
  viewport: ViewportSize,
): FittedMenuPosition {
  const viewportBottom = viewport.height - SUB_TOOL_VIEWPORT_MARGIN;
  const rightLimit = Math.max(SUB_TOOL_VIEWPORT_MARGIN, viewport.width - SUB_TOOL_VIEWPORT_MARGIN - panel.width);
  const aboveBottom = anchor.top - SUB_TOOL_PANEL_GAP;
  const belowTop = anchor.bottom + SUB_TOOL_PANEL_GAP;
  const aboveSpace = Math.max(0, aboveBottom - SUB_TOOL_VIEWPORT_MARGIN);
  const belowSpace = Math.max(0, viewportBottom - belowTop);
  const openBelow = panel.height > aboveSpace && belowSpace > aboveSpace;
  const overlapsAnchor = panel.height > aboveSpace && panel.height > belowSpace;
  const left = Math.min(rightLimit, Math.max(SUB_TOOL_VIEWPORT_MARGIN, anchor.left + (anchor.width - panel.width) / 2));
  const top = overlapsAnchor
    ? Math.max(SUB_TOOL_VIEWPORT_MARGIN, Math.min(anchor.top, viewportBottom - panel.height))
    : openBelow
      ? belowTop
      : Math.max(SUB_TOOL_VIEWPORT_MARGIN, aboveBottom - panel.height);

  return {
    left: left - anchor.left,
    top: top - anchor.top,
  };
}

export function hasControlledDescendant (roots: readonly (HTMLElement | null)[], menuId: string): boolean {
  for (const root of roots) {
    if (!root) {
      continue;
    }
    const triggers = root.querySelectorAll('[aria-controls]');

    for (let i = 0; i < triggers.length; i += 1) {
      if (triggers[i].getAttribute('aria-controls') === menuId) {
        return true;
      }
    }
  }

  return false;
}
