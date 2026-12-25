export type CropBox = { x: number; y: number; width: number; height: number }
export type ImageSize = { width: number; height: number }

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

export function cropPixelSize (box: CropBox, image: ImageSize): ImageSize {
  return { width: Math.round(box.width * image.width), height: Math.round(box.height * image.height) };
}

export function resizeCropPixels (box: CropBox, image: ImageSize, axis: 'width' | 'height', pixels: number, locked: boolean): CropBox {
  if (!Number.isFinite(pixels) || pixels < 1 || image.width < 1 || image.height < 1) {
    return box;
  }
  const maxWidth = (1 - box.x) * image.width;
  const maxHeight = (1 - box.y) * image.height;
  const ratio = box.width * image.width / (box.height * image.height);

  if (!Number.isFinite(ratio) || ratio <= 0) {
    return box;
  }
  let width = axis === 'width' ? pixels : locked ? pixels * ratio : box.width * image.width;
  let height = axis === 'height' ? pixels : locked ? pixels / ratio : box.height * image.height;

  if (locked) {
    const scale = Math.min(1, maxWidth / width, maxHeight / height);

    width *= scale;
    height *= scale;
  }

  return {
    x: box.x,
    y: box.y,
    width: clamp(width, 1, maxWidth) / image.width,
    height: clamp(height, 1, maxHeight) / image.height,
  };
}

export function cropBoxForRatio (image: ImageSize, ratio: number): CropBox {
  if (image.width < 1 || image.height < 1 || !Number.isFinite(ratio) || ratio <= 0) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  const width = Math.min(image.width, image.height * ratio);
  const height = width / ratio;

  return {
    x: (image.width - width) / (2 * image.width),
    y: (image.height - height) / (2 * image.height),
    width: width / image.width,
    height: height / image.height,
  };
}
