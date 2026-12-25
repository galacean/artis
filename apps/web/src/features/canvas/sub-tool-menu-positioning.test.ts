import { describe, expect, it } from 'vitest';
import {
  SUB_TOOL_PANEL_GAP,
  SUB_TOOL_VIEWPORT_MARGIN,
  computeFittedMenuPosition,
  computeFloatingMenuPosition,
} from './sub-tool-menu-positioning';

describe('sub-tool-menu-positioning', () => {
  it('floating 模式在下方空间不足且上方更宽裕时向上展开', () => {
    const pos = computeFloatingMenuPosition(
      { left: 100, top: 520, bottom: 550, width: 32 },
      { width: 200, height: 180 },
      { width: 800, height: 600 },
    );

    expect(pos.top).toBe('auto');
    expect(pos.bottom).toBe(600 - 520 + SUB_TOOL_PANEL_GAP);
    expect(pos.left).toBe(100);
    expect(pos.maxHeight).toBe(520 - SUB_TOOL_VIEWPORT_MARGIN - SUB_TOOL_PANEL_GAP);
  });

  it('floating 模式水平方向不会超出视口右边界', () => {
    const pos = computeFloatingMenuPosition(
      { left: 720, top: 100, bottom: 132, width: 32 },
      { width: 200, height: 120 },
      { width: 800, height: 600 },
    );

    expect(pos.left).toBe(800 - SUB_TOOL_VIEWPORT_MARGIN - 200);
    expect(pos.top).toBe(132 + SUB_TOOL_PANEL_GAP);
    expect(pos.bottom).toBe('auto');
  });

  it('fitViewport 模式在上方空间不足时自动翻转到锚点下方', () => {
    const pos = computeFittedMenuPosition(
      { left: 300, top: 40, bottom: 72, width: 32 },
      { width: 240, height: 200 },
      { width: 800, height: 600 },
    );

    expect(pos.top).toBe(72 + SUB_TOOL_PANEL_GAP - 40);
    expect(pos.left).toBe((32 - 240) / 2);
  });
});
