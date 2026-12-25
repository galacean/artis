import {
  gizmoConfig,
  resizeSelectionConfig,
  selectionPreviewConfig,
  spriteTextEditConfig,
  itemCreateConfig,
  imageCutConfig,
  imageExpandConfig,
} from '@galacean/artis';
import type { Artis, ArtisBackgroundConfig } from '@galacean/artis';
import { productConfig } from 'virtual:product-config';
import { isHexColor } from '../../../shared/product';
import type { ThemeMode } from '../../../shared/product';

export type CanvasBackground = { type: 'theme' } | { type: 'color'; color: string } | { type: 'transparent' }

/** Convert a CSS hex colour into the Gizmo's 0xRRGGBBAA format. */
export function colorToUint (value: string): number {
  if (!isHexColor(value)) {
    throw new Error(`Canvas colour must be a three, four, six, or eight digit hexadecimal colour, received: ${value}`);
  }
  let hex = value.trim().slice(1);

  if (hex.length === 3 || hex.length === 4) {
    hex = hex.split('').map(part => part + part).join('');
  }

  return Number.parseInt(hex.length === 6 ? `${hex}ff` : hex, 16);
}

export function canvasBackgroundConfig (mode: ThemeMode, background: CanvasBackground): ArtisBackgroundConfig {
  const tokens = productConfig.theme.modes[mode];

  if (background.type === 'color') {
    return { type: 'color', color: background.color };
  }
  if (background.type === 'transparent') {
    return { type: 'chess-board', colorA: tokens.mediaCheckerLight, colorB: tokens.mediaCheckerDark };
  }

  return { type: 'color', color: tokens.bg };
}

export function canvasGizmoConfigs (mode: ThemeMode) {
  const tokens = productConfig.theme.modes[mode];
  const color = colorToUint(tokens.selection);
  const strong = colorToUint(tokens.selectionStrong);

  return [
    gizmoConfig(selectionPreviewConfig, {
      preSelectedColor: color,
      regionBoxColor: colorToUint(tokens.selectionRegionFill),
      regionWireframeColor: colorToUint(tokens.selectionRegionBorder),
    }),
    gizmoConfig(resizeSelectionConfig, { wireframeColor: color, cornerLineColor: color, frameMoveLineColor: color, cornerFillColor: colorToUint(tokens.bg), sizeTextColor: colorToUint(tokens.textMuted), nameTextColor: colorToUint(tokens.textMuted) }),
    gizmoConfig(spriteTextEditConfig, {
      editBoxColor: colorToUint(tokens.textEditFill),
      editBoxLineColor: color,
      editBoxPreSelectedColor: colorToUint(tokens.textEditHoverFill),
      editBoxLinePreSelectedColor: color,
    }),
    gizmoConfig(itemCreateConfig, {
      frameBorderColor: colorToUint(tokens.frameCreateBorder),
      frameFillColor: colorToUint(tokens.frameCreateFill),
      frameChildBoxColor: colorToUint(tokens.frameCreateChildBorder),
    }),
    gizmoConfig(imageCutConfig, { cutBoxLineColor: strong, itemBoxLineColor: color, cutBoxCornerLineColor: strong, gridLineColor: strong }),
    gizmoConfig(imageExpandConfig, { expandBoxLineColor: strong, expandBoxCornerLineColor: strong, gridLineColor: strong }),
  ];
}

/** View-only updates: never execute document commands or recreate the editor. */
export function applyCanvasTheme (artis: Pick<Artis, 'setBackground' | 'gizmoManager'>, mode: ThemeMode, background: CanvasBackground): void {
  artis.setBackground(canvasBackgroundConfig(mode, background));
  for (const [definition, partial] of canvasGizmoConfigs(mode)) {
    artis.gizmoManager.configs.set(definition, partial);
  }
}
