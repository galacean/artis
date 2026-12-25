import type { CanvasItem } from '../protocol.js';
export function sizeMedia(item: CanvasItem, width?: number, height?: number): void {
  if (!width || !height || width <= 0 || height <= 0) {
    return;
  }
  const automatic = item.extension?.artisWorkspaceLayout as {
    width: boolean;
    height: boolean;
  } | undefined;

  if (automatic?.width && automatic.height) {
    const scale = Math.min(1, 480 / width, 320 / height);

    item.property.width = width * scale;
    item.property.height = height * scale;
  } else if (automatic?.width) {
    item.property.width = Number(item.property.height) * width / height;
  } else if (automatic?.height) {
    item.property.height = Number(item.property.width) * height / width;
  }
  item.property.sizeMode = 'fixed';
}
