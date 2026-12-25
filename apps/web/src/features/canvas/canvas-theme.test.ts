// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GizmoManager,
  resizeSelectionConfig,
  selectionPreviewConfig,
  spriteTextEditConfig,
  itemCreateConfig,
  imageCutConfig,
  imageExpandConfig,
} from '@galacean/artis';
import type { Artis } from '@galacean/artis';
import { productConfig } from 'virtual:product-config';
import { applyCanvasTheme, canvasBackgroundConfig, canvasGizmoConfigs, colorToUint } from './canvas-theme';
import type { CanvasBackground } from './canvas-theme';
import { bindCanvasTheme } from './canvas-theme-binding';
import { initializeTheme, setTheme } from '../theme/theme-store';

let disposeTheme: (() => void) | undefined;
let unbind: (() => void) | undefined;

afterEach(() => {
  unbind?.();
  disposeTheme?.();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

describe('canvas theme adapter', () => {
  it.each([
    ['#fff', 0xffffffff],
    ['#123', 0x112233ff],
    ['#1234', 0x11223344],
    ['#ffffff', 0xffffffff],
    ['#137f60', 0x137f60ff],
    [' #ABCDEF80 ', 0xabcdef80],
    ['#12345600', 0x12345600],
    ['#0000', 0x00000000],
  ])('encodes CSS %s as RGBA, retaining explicit alpha', (css, expected) => {
    expect(colorToUint(css)).toBe(expected);
  });

  it.each(['red', '#12', '#12345', '#1234567', '#gggggg'])('rejects invalid hexadecimal color %s', css => {
    expect(() => colorToUint(css)).toThrow('Canvas colour must be');
  });

  it.each([
    { mode: 'light', color: 0x137f60ff, strong: 0x168b68ff, background: 0xffffffff, label: 0x6d7471ff },
    { mode: 'dark', color: 0x56d5aaff, strong: 0x7ce5bdff, background: 0x141816ff, label: 0xa6b8adff },
  ] as const)('applies $mode RGBA colors and translucent fills to the real Gizmo configs', ({ mode, color, strong, background, label }) => {
    const manager = new GizmoManager();

    for (const [definition, partial] of canvasGizmoConfigs(mode)) {
      manager.configs.set(definition, partial);
    }
    expect(manager.configs.get(resizeSelectionConfig)).toMatchObject({
      wireframeColor: color, cornerLineColor: color, frameMoveLineColor: color,
      cornerFillColor: background, nameTextColor: label, sizeTextColor: label,
    });
    expect(manager.configs.get(selectionPreviewConfig)).toMatchObject({
      preSelectedColor: color,
      regionBoxColor: mode === 'light' ? 0x137f602b : 0x56d5aa2b,
      regionWireframeColor: mode === 'light' ? 0x137f60c7 : 0x56d5aac7,
    });
    expect(manager.configs.get(spriteTextEditConfig)).toMatchObject({
      editBoxColor: mode === 'light' ? 0x137f6026 : 0x56d5aa26,
      editBoxPreSelectedColor: mode === 'light' ? 0x137f6040 : 0x56d5aa40,
      editBoxLineColor: color, editBoxLinePreSelectedColor: color,
    });
    expect(manager.configs.get(itemCreateConfig)).toMatchObject({
      frameBorderColor: mode === 'light' ? 0x137f60cc : 0x56d5aacc,
      frameFillColor: mode === 'light' ? 0x137f6026 : 0x56d5aa26,
      frameChildBoxColor: mode === 'light' ? 0x137f6059 : 0x56d5aa59,
    });
    expect(manager.configs.get(imageCutConfig)).toMatchObject({
      cutBoxLineColor: strong, itemBoxLineColor: color, cutBoxCornerLineColor: strong, gridLineColor: strong,
    });
    expect(manager.configs.get(imageExpandConfig)).toMatchObject({
      expandBoxLineColor: strong, expandBoxCornerLineColor: strong, gridLineColor: strong,
    });
  });

  it('uses each configured overlay color and alpha independently of selection', () => {
    const tokens = productConfig.theme.modes.light;
    const original = { ...tokens };

    try {
      Object.assign(tokens, {
        selectionRegionFill: '#12345600', selectionRegionBorder: '#23456789',
        textEditFill: '#34567812', textEditHoverFill: '#45678923',
        frameCreateBorder: '#56789a34', frameCreateFill: '#6789ab45', frameCreateChildBorder: '#fedcba98',
      });
      const manager = new GizmoManager();

      for (const [definition, partial] of canvasGizmoConfigs('light')) {
        manager.configs.set(definition, partial);
      }
      expect(manager.configs.get(resizeSelectionConfig).wireframeColor).toBe(0x137f60ff);
      expect(manager.configs.get(selectionPreviewConfig)).toMatchObject({
        regionBoxColor: 0x12345600, regionWireframeColor: 0x23456789,
      });
      expect(manager.configs.get(spriteTextEditConfig)).toMatchObject({
        editBoxColor: 0x34567812, editBoxPreSelectedColor: 0x45678923,
      });
      expect(manager.configs.get(itemCreateConfig)).toMatchObject({
        frameBorderColor: 0x56789a34, frameFillColor: 0x6789ab45, frameChildBoxColor: 0xfedcba98,
      });
    } finally {
      Object.assign(tokens, original);
    }
  });

  it('changes default and checker backgrounds while preserving an exact custom color', () => {
    expect(canvasBackgroundConfig('light', { type: 'theme' })).toEqual({ type: 'color', color: productConfig.theme.modes.light.bg });
    expect(canvasBackgroundConfig('dark', { type: 'theme' })).toEqual({ type: 'color', color: productConfig.theme.modes.dark.bg });
    for (const mode of ['light', 'dark'] as const) {
      expect(canvasBackgroundConfig(mode, { type: 'color', color: '#123456' })).toEqual({ type: 'color', color: '#123456' });
      expect(canvasBackgroundConfig(mode, { type: 'transparent' })).toEqual({
        type: 'chess-board', colorA: productConfig.theme.modes[mode].mediaCheckerLight, colorB: productConfig.theme.modes[mode].mediaCheckerDark,
      });
    }
  });

  it('updates the existing view and gizmo configs without document or history access', () => {
    const setBackground = vi.fn();
    const set = vi.fn();
    // Only view capabilities are provided; document mutation would fail this test.
    const artis = { setBackground, gizmoManager: { configs: { set } } } as unknown as Pick<Artis, 'setBackground' | 'gizmoManager'>;

    applyCanvasTheme(artis, 'light', { type: 'theme' });
    applyCanvasTheme(artis, 'dark', { type: 'color', color: '#123456' });
    expect(setBackground).toHaveBeenLastCalledWith({ type: 'color', color: '#123456' });
    const resize = set.mock.calls.findLast(([definition]) => definition.id === 'resize-selection')!;

    expect(resize[1]).toMatchObject({
      wireframeColor: 0x56d5aaff,
      cornerFillColor: 0x141816ff,
      nameTextColor: 0xa6b8adff,
    });
    expect(set).toHaveBeenCalledTimes(12);
  });

  it('applies the latest theme after startup, retains manual backgrounds, and stops updating after disposal', () => {
    disposeTheme = initializeTheme();
    const setBackground = vi.fn();
    const set = vi.fn();
    const artis = { setBackground, gizmoManager: { configs: { set } } } as unknown as Pick<Artis, 'setBackground' | 'gizmoManager'>;
    let background: CanvasBackground = { type: 'theme' };

    // The theme may change while the caller is awaiting editor startup.
    setTheme('dark');
    unbind = bindCanvasTheme(artis, () => background);
    expect(setBackground).toHaveBeenLastCalledWith({ type: 'color', color: productConfig.theme.modes.dark.bg });
    background = { type: 'color', color: '#123456' };
    setTheme('light');
    expect(setBackground).toHaveBeenLastCalledWith({ type: 'color', color: '#123456' });
    background = { type: 'transparent' };
    setTheme('dark');
    expect(setBackground).toHaveBeenLastCalledWith(canvasBackgroundConfig('dark', background));
    unbind();
    setBackground.mockClear();
    set.mockClear();
    setTheme('light');
    expect(setBackground).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });
});
