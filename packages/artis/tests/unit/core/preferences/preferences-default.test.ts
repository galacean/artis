/**
 * "Test the default values for UserPreferencesManager."
 *
 * Lock the default blacklist for "Ignore Interaction": SceneArtis createMaskScene creates the "Main Composite Mask" of the main viewport overlay.
 * null+Frame artboards) are included in ignoredInteractionNames by default, remaining visible without selection/editing or inclusion in public items.
 * Pure data assertions, not relying on Player/WebGL.
 */
import { it, expect, describe } from 'vitest';
import { UserPreferencesManager } from '../../../../src/core/preferences';

describe('UserPreferencesManager - ignoredInteractionNames 默认名单', () => {
  it('默认含主视口蒙版「主合成蒙版」（可见但忽略交互）', () => {
    const manager = new UserPreferencesManager();

    expect(manager.page.ignoredInteractionNames).toContain('主合成蒙版');
  });

  it('setPage 显式覆盖 ignoredInteractionNames 时以用户值为准（Object.assign 整组替换，不再保留默认蒙版名）', () => {
    const manager = new UserPreferencesManager();

    manager.setPage({ ignoredInteractionNames: ['custom-overlay'] });
    expect(manager.page.ignoredInteractionNames).toEqual(['custom-overlay']);
  });

  it('未提供 page 时其余默认字段不丢失', () => {
    const manager = new UserPreferencesManager();

    expect(manager.page.filterItemNames).toEqual([]);
    expect(manager.page.groupVisible).toBe(true);
    expect(manager.page.minZoom).toBe(0.05);
  });
});
