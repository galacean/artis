import { it, expect, describe } from 'vitest';
import {
  iconConfig as rootIconConfig,
  maskConfig as rootMaskConfig,
  loadingConfig as rootLoadingConfig,
  imageCutConfig as rootImageCutConfig,
  itemCreateConfig as rootItemCreateConfig,
  imageExpandConfig as rootImageExpandConfig,
  selectionSnapConfig as rootSelectionSnapConfig,
  spriteTextEditConfig as rootSpriteTextEditConfig,
  resizeSelectionConfig as rootResizeSelectionConfig,
  viewportOverlayConfig as rootViewportOverlayConfig,
  selectionPreviewConfig as rootSelectionPreviewConfig,
  viewportNavigationConfig as rootViewportNavigationConfig,
} from '../../../src';
import {
  iconConfig,
  maskConfig,
  loadingConfig,
  imageCutConfig,
  itemCreateConfig,
  imageExpandConfig,
  selectionSnapConfig,
  spriteTextEditConfig,
  resizeSelectionConfig,
  viewportOverlayConfig,
  selectionPreviewConfig,
  viewportNavigationConfig,
} from '../../../src/shared';

describe('gizmo config root exports', () => {
  it.each([
    ['iconConfig', rootIconConfig, iconConfig],
    ['imageCutConfig', rootImageCutConfig, imageCutConfig],
    ['imageExpandConfig', rootImageExpandConfig, imageExpandConfig],
    ['itemCreateConfig', rootItemCreateConfig, itemCreateConfig],
    ['loadingConfig', rootLoadingConfig, loadingConfig],
    ['maskConfig', rootMaskConfig, maskConfig],
    ['resizeSelectionConfig', rootResizeSelectionConfig, resizeSelectionConfig],
    ['selectionPreviewConfig', rootSelectionPreviewConfig, selectionPreviewConfig],
    ['selectionSnapConfig', rootSelectionSnapConfig, selectionSnapConfig],
    ['spriteTextEditConfig', rootSpriteTextEditConfig, spriteTextEditConfig],
    ['viewportNavigationConfig', rootViewportNavigationConfig, viewportNavigationConfig],
    ['viewportOverlayConfig', rootViewportOverlayConfig, viewportOverlayConfig],
  ])('exports %s with the shared facade identity', (_name, rootConfig, sharedConfig) => {
    expect(rootConfig).toBe(sharedConfig);
  });
});
