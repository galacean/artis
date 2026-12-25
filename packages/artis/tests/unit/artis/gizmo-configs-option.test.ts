// @vitest-environment jsdom
import { it, expect, describe } from 'vitest';
import type { GizmoConfigOverride } from '../../../src/core/gizmo/gizmo-config-override';
import { gizmoConfig, applyGizmoConfigs } from '../../../src/core/gizmo/gizmo-config-override';
import { maskConfig, GizmoManager, defineConfig, loadingConfig, spriteTextEditConfig, resizeSelectionConfig, viewportOverlayConfig, selectionPreviewConfig, viewportNavigationConfig } from '../../../src/shared';

/**
 * ArtisOptions.gizmoConfigs is injected as an entry parameter during the initialization process, with the helper function for constructing the path.
 */
describe('gizmoConfig override helper (Artis 侧)', () => {
  it('returns a readonly [definition, partial] tuple preserving the passed definition identity', () => {
    const override = gizmoConfig(maskConfig, { brushSize: 30 });

    expect(Array.isArray(override)).toBe(true);
    expect(override).toHaveLength(2);
    expect(override[0]).toBe(maskConfig);
    expect(override[1]).toEqual({ brushSize: 30 });
  });

  it('accepts a mix of different config tokens in one override array', () => {
    const overrides: readonly GizmoConfigOverride[] = [
      gizmoConfig(maskConfig, { brushSize: 12 }),
      gizmoConfig(viewportOverlayConfig, { outerMaskEnabled: false }),
    ];

    expect(overrides[0][0]).toBe(maskConfig);
    expect(overrides[1][0]).toBe(viewportOverlayConfig);
  });

  it('applies overrides to a custom (vendor) config definition too', () => {
    const vendor = defineConfig({ id: 'vendor.custom', defaults: { size: 1, color: 0 } });

    const manager = new GizmoManager().configs;

    for (const [definition, partial] of [gizmoConfig(vendor, { size: 9 })]) {
      manager.set(definition, partial);
    }

    expect(manager.get(vendor).size).toBe(9);
    expect(manager.get(vendor).color).toBe(0);
  });
});

describe('applyGizmoConfigs (ArtisOptions.gizmoConfigs 注入路径)', () => {
  it('is a no-op when no overrides are provided', () => {
    const manager = new GizmoManager();

    expect(() => applyGizmoConfigs(manager)).not.toThrow();
    expect(manager.configs.get(maskConfig).brushSize)
      .toBe(maskConfig.defaults.brushSize);
  });

  it('applies a single override onto the manager, preserving untouched defaults', () => {
    const manager = new GizmoManager();

    applyGizmoConfigs(manager, [
      gizmoConfig(maskConfig, { brushSize: 30 }),
    ]);

    const value = manager.configs.get(maskConfig);

    expect(value.brushSize).toBe(30);
    expect(value.brushColor).toBe(maskConfig.defaults.brushColor);
  });

  it('applies mixed-token overrides in declaration order', () => {
    const manager = new GizmoManager();

    applyGizmoConfigs(manager, [
      gizmoConfig(maskConfig, { brushSize: 12 }),
      gizmoConfig(viewportOverlayConfig, { outerMaskEnabled: false, safeAreaEnabled: true }),
      gizmoConfig(resizeSelectionConfig, { cornerLineWidth: 3 }),
    ]);

    expect(manager.configs.get(maskConfig).brushSize).toBe(12);
    expect(manager.configs.get(viewportOverlayConfig).outerMaskEnabled).toBe(false);
    expect(manager.configs.get(viewportOverlayConfig).safeAreaEnabled).toBe(true);
    expect(manager.configs.get(resizeSelectionConfig).cornerLineWidth).toBe(3);
    // Do not modify fields that are not involved.
    expect(manager.configs.get(viewportOverlayConfig).boxColor)
      .toBe(viewportOverlayConfig.defaults.boxColor);
  });

  it('later overrides of the same token merge with earlier ones', () => {
    const manager = new GizmoManager();

    applyGizmoConfigs(manager, [
      gizmoConfig(maskConfig, { brushSize: 30 }),
      gizmoConfig(maskConfig, { brushColor: 0xffffff }),
    ]);

    const value = manager.configs.get(maskConfig);

    expect(value.brushSize).toBe(30);
    expect(value.brushColor).toBe(0xffffff);
  });

  it('still allows a runtime set to override an injected value', () => {
    const manager = new GizmoManager();

    applyGizmoConfigs(manager, [
      gizmoConfig(maskConfig, { brushSize: 30 }),
    ]);

    manager.configs.set(maskConfig, { brushSize: 5 });

    expect(manager.configs.get(maskConfig).brushSize).toBe(5);
  });

  it('does not change values when the override equals the current effective value', () => {
    const manager = new GizmoManager();
    const token = resizeSelectionConfig;
    const before = manager.configs.get(token).wireframeWidth;

    applyGizmoConfigs(manager, [
      gizmoConfig(token, { wireframeWidth: before }),
    ]);

    expect(manager.configs.get(token).wireframeWidth).toBe(before);
  });

  it('exposes the override array type to ArtisOptions at the type level', () => {
    // Assert at compile time: GizmoConfigOverride can hold multiple token tuples and form a readonly array.
    const overrides: readonly GizmoConfigOverride[] = [
      gizmoConfig(maskConfig, { brushSize: 5 }),
      gizmoConfig(viewportOverlayConfig, { safeAreaEnabled: false }),
    ];

    expect(overrides).toHaveLength(2);
  });
});

describe('loadingConfig.loadingFragment disabled values', () => {
  it('uses an invisible shader when configured with false', () => {
    const manager = new GizmoManager();

    applyGizmoConfigs(manager, [gizmoConfig(loadingConfig, { loadingFragment: false })]);

    expect(manager.configs.get(loadingConfig).loadingFragment).toContain('discard;');
  });

  it('uses an invisible shader when configured with an empty string', () => {
    const manager = new GizmoManager();

    applyGizmoConfigs(manager, [gizmoConfig(loadingConfig, { loadingFragment: '' })]);

    expect(manager.configs.get(loadingConfig).loadingFragment).toContain('discard;');
  });

  it('preserves a custom fragment string', () => {
    const manager = new GizmoManager();

    applyGizmoConfigs(manager, [gizmoConfig(loadingConfig, { loadingFragment: 'custom fragment' })]);

    expect(manager.configs.get(loadingConfig).loadingFragment).toBe('custom fragment');
  });
});

/**
 * Product-level default injection for three examples (replacing test pages with the same configuration): checkbox color / text input box color / zoom view step length.
 *
 * All three are injected at the construction time. Verify that `applyGizmoConfigs` merges the `partial` into the corresponding token while preserving the ones that are not default.
 * And runtime `set` can still override it -- i.e., `ArtisOptions.gizmoConfigs` is feasible in jsdom without WebGL.
 */
describe('applyGizmoConfigs 产品级默认注入（预选框/文本框/缩放步长）', () => {
  it('注入预选框颜色：selectionPreviewConfig.preSelectedColor 覆盖默认蓝、其余字段保留默认', () => {
    const manager = new GizmoManager();

    applyGizmoConfigs(manager, [
      gizmoConfig(selectionPreviewConfig, { preSelectedColor: 0xFF8800 }),
    ]);

    const value = manager.configs.get(selectionPreviewConfig);

    expect(value.preSelectedColor).toBe(0xFF8800);
    // Do not modify fields that are not involved.
    expect(value.preSelectedWidth).toBe(selectionPreviewConfig.defaults.preSelectedWidth);
    expect(value.regionBoxColor).toBe(selectionPreviewConfig.defaults.regionBoxColor);
  });

  it('注入文本交互框颜色：spriteTextEditConfig.editBoxColor + editBoxLineColor 同时覆盖默认', () => {
    const manager = new GizmoManager();

    applyGizmoConfigs(manager, [
      gizmoConfig(spriteTextEditConfig, {
        editBoxColor: 0x111111,
        editBoxLineColor: 0x222222,
      }),
    ]);

    const value = manager.configs.get(spriteTextEditConfig);

    expect(value.editBoxColor).toBe(0x111111);
    expect(value.editBoxLineColor).toBe(0x222222);
    // Do not modify fields that are not involved.
    expect(value.boxLineWidth).toBe(spriteTextEditConfig.defaults.boxLineWidth);
  });

  it('注入缩放视图步长：viewportNavigationConfig.zoomStep 覆盖默认 0.1', () => {
    const manager = new GizmoManager();

    // Assert the default value to prevent drift in the test page.
    expect(manager.configs.get(viewportNavigationConfig).zoomStep).toBe(0.1);

    applyGizmoConfigs(manager, [
      gizmoConfig(viewportNavigationConfig, { zoomStep: 0.2 }),
    ]);

    const value = manager.configs.get(viewportNavigationConfig);

    expect(value.zoomStep).toBe(0.2);
    // Do not modify fields that are not involved.
    expect(value.scrollWheelZoom).toBe(viewportNavigationConfig.defaults.scrollWheelZoom);
    expect(value.invertZoom).toBe(viewportNavigationConfig.defaults.invertZoom);
  });

  it('三例可在同一次 ArtisOptions.gizmoConfigs 中一次性注入（声明序合并、互不干扰）', () => {
    const manager = new GizmoManager();

    applyGizmoConfigs(manager, [
      gizmoConfig(selectionPreviewConfig, { preSelectedColor: 0xFF8800 }),
      gizmoConfig(spriteTextEditConfig, { editBoxColor: 0x111111, editBoxLineColor: 0x222222 }),
      gizmoConfig(viewportNavigationConfig, { zoomStep: 0.2 }),
    ]);

    expect(manager.configs.get(selectionPreviewConfig).preSelectedColor).toBe(0xFF8800);
    expect(manager.configs.get(spriteTextEditConfig).editBoxColor).toBe(0x111111);
    expect(manager.configs.get(spriteTextEditConfig).editBoxLineColor).toBe(0x222222);
    expect(manager.configs.get(viewportNavigationConfig).zoomStep).toBe(0.2);
  });

  it('注入后运行期 set 仍可覆盖注入的缩放步长（产品默认可被终端/运行期再调）', () => {
    const manager = new GizmoManager();

    applyGizmoConfigs(manager, [
      gizmoConfig(viewportNavigationConfig, { zoomStep: 0.2 }),
    ]);
    manager.configs.set(viewportNavigationConfig, { zoomStep: 0.05 });

    expect(manager.configs.get(viewportNavigationConfig).zoomStep).toBe(0.05);
  });
});
