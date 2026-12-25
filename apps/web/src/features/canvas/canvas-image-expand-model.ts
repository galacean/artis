import type { MediaModelDescriptor } from '@galacean/artis-app-protocol';
import { translate as t, LocalizedError } from '../../shared/i18n';

export type ExpandBox = { x: number; y: number; width: number; height: number }
export type ImageSize = { width: number; height: number }
export type ExpandMargins = { left: number; top: number; right: number; bottom: number }
export type ExpandTargetSize = ImageSize & ExpandMargins

const MAX_DIMENSION = 8192;
const MAX_PIXELS = 32_000_000;

const finitePositive = (value: number): boolean => Number.isFinite(value) && value > 0;

/** Convert an image-relative expansion box into pixel margins on all four sides. */
export function expandPixelMargins (box: ExpandBox, image: ImageSize): ExpandMargins {
  if (!finitePositive(image.width) || !finitePositive(image.height)) {
    return { left: 0, top: 0, right: 0, bottom: 0 };
  }

  return {
    left: Math.max(0, Math.round(-box.x * image.width)),
    top: Math.max(0, Math.round(-box.y * image.height)),
    right: Math.max(0, Math.round((box.x + box.width - 1) * image.width)),
    bottom: Math.max(0, Math.round((box.y + box.height - 1) * image.height)),
  };
}

export function expandTargetSize (image: ImageSize, margins: ExpandMargins): ExpandTargetSize {
  return {
    width: image.width + margins.left + margins.right,
    height: image.height + margins.top + margins.bottom,
    ...margins,
  };
}

/** Derive an Artis expansion box from pixel margins on all four sides. */
export function expandBoxFromMargins (image: ImageSize, margins: ExpandMargins): ExpandBox {
  const target = expandTargetSize(image, margins);

  return {
    x: -margins.left / image.width,
    y: -margins.top / image.height,
    width: target.width / image.width,
    height: target.height / image.height,
  };
}

/** Build a centered expansion box at the target aspect ratio, using the original image as the minimum content area. */
export function expandBoxForRatio (image: ImageSize, ratio: number): ExpandBox {
  if (!finitePositive(image.width) || !finitePositive(image.height) || !finitePositive(ratio)) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  const imageRatio = image.width / image.height;
  const targetWidth = ratio >= imageRatio ? image.height * ratio : image.width;
  const targetHeight = ratio >= imageRatio ? image.height : image.width / ratio;
  const left = Math.max(0, Math.round((targetWidth - image.width) / 2));
  const top = Math.max(0, Math.round((targetHeight - image.height) / 2));
  const right = Math.max(0, Math.round(targetWidth - image.width - left));
  const bottom = Math.max(0, Math.round(targetHeight - image.height - top));

  return expandBoxFromMargins(image, { left, top, right, bottom });
}

/** Resize the expansion box to target canvas pixel dimensions; keep the original image centered when centered=true. */
export function expandBoxForTargetSize (box: ExpandBox, image: ImageSize, size: ImageSize, centered: boolean): ExpandBox {
  if (!finitePositive(image.width) || !finitePositive(image.height) || !finitePositive(size.width) || !finitePositive(size.height)) {
    return box;
  }
  const width = Math.max(size.width / image.width, 1);
  const height = Math.max(size.height / image.height, 1);

  if (centered) {
    return { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
  }
  const x = Math.min(box.x, 0);
  const y = Math.min(box.y, 0);

  return {
    x,
    y,
    width: Math.max(x + width, 1) - x,
    height: Math.max(y + height, 1) - y,
  };
}

export function resizeExpandMargin (box: ExpandBox, image: ImageSize, side: keyof ExpandMargins, value: number): ExpandBox {
  if (!finitePositive(image.width) || !Number.isFinite(value) || value < 0) {
    return box;
  }
  const margins = expandPixelMargins(box, image);

  margins[side] = Math.round(value);

  return expandBoxFromMargins(image, margins);
}

export function hasExpansion (box: ExpandBox, image: ImageSize): boolean {
  const margins = expandPixelMargins(box, image);

  return margins.left + margins.top + margins.right + margins.bottom > 0;
}

/** OpenAI-compatible images/edits accepts a small set of output sizes. */
export function providerImageSize (target: ImageSize): string {
  const ratio = target.width / Math.max(1, target.height);

  if (ratio >= 1.35) {
    return '1536x1024';
  }
  if (ratio <= 0.75) {
    return '1024x1536';
  }

  return '1024x1024';
}

export function buildExpandClientRequestId (projectId: string, sourceItemId: string, sourceAssetPath: string, margins: ExpandMargins, model: string): string {
  return [projectId, sourceItemId, sourceAssetPath, margins.left, margins.top, margins.right, margins.bottom, model].join(':');
}

export function expandModelDescriptors (models: MediaModelDescriptor[]): MediaModelDescriptor[] {
  return models.filter(model => model.surface === 'image' && ['custom-image', 'custom-gateway'].includes(model.providerId) && model.capabilities.includes('inpaint'));
}

/** Explain why the configured image model cannot be used by the mask-based
 * first-phase outpaint adapter. */
export function expandModelAvailabilityMessage (models: MediaModelDescriptor[]): string {
  const configured = models.filter(model => model.surface === 'image' && ['custom-image', 'custom-gateway'].includes(model.providerId));

  if (configured.length === 0) {
    return t('canvas:canvasImageExpandModel.configureCustomImageOrCustomGatewayPicture');
  }
  const details = configured.map(model => {
    const capabilities = model.capabilities.join('/') || t('canvas:canvasImageExpandModel.noKnownAbility');

    return `${model.label}（${capabilities}）`;
  }).join('、');

  return t('canvas:canvasImageExpandModel.currentModelDoesNotSupportMaskInpaint', { value1: details });
}

type PaddedImageFiles = {
  sourceFile: File;
  maskFile: File;
  sourceWidth: number;
  sourceHeight: number;
  targetWidth: number;
  targetHeight: number;
  margins: ExpandMargins;
}

function loadImage (url: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException(t('canvas:canvasImageExpandModel.imageExpansionHasBeenCanceled'), 'AbortError'));

      return;
    }
    const image = new Image();

    image.crossOrigin = 'anonymous';
    const abort = (): void => {
      image.src = '';
      reject(new DOMException(t('canvas:canvasImageExpandModel.imageExpansionHasBeenCanceled'), 'AbortError'));
    };

    signal?.addEventListener('abort', abort, { once: true });
    image.onload = () => {
      signal?.removeEventListener('abort', abort);
      resolve(image);
    };
    image.onerror = () => {
      signal?.removeEventListener('abort', abort);
      reject(new LocalizedError('canvas:canvasImageExpandModel.unableToReadOriginalImageCheckResource'));
    };
    image.src = url;
  });
}

export async function readImagePixelSize (url: string, signal?: AbortSignal): Promise<ImageSize> {
  const image = await loadImage(url, signal);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;

  if (!finitePositive(width) || !finitePositive(height)) {
    throw new LocalizedError('canvas:canvasImageExpandModel.generatedImageDoesNotHaveValidPixel');
  }

  return { width, height };
}

function canvasBlob (canvas: HTMLCanvasElement, signal?: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException(t('canvas:canvasImageExpandModel.imageExpansionHasBeenCanceled'), 'AbortError'));

      return;
    }
    canvas.toBlob(blob => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new LocalizedError('canvas:canvasImageExpandModel.browserCannotEncodeExpandedImageInputImage'));
      }
    }, 'image/png');
  });
}

/** Generate a same-sized padded source and RGBA mask in the browser; the original image region is opaque and the expanded region transparent. */
export async function createPaddedImageFiles (sourceURL: string, box: ExpandBox, signal?: AbortSignal): Promise<PaddedImageFiles> {
  const image = await loadImage(sourceURL, signal);
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;

  if (!finitePositive(sourceWidth) || !finitePositive(sourceHeight)) {
    throw new LocalizedError('canvas:canvasImageExpandModel.originalImageHasNoValidPixelSize');
  }
  const margins = expandPixelMargins(box, { width: sourceWidth, height: sourceHeight });
  const target = expandTargetSize({ width: sourceWidth, height: sourceHeight }, margins);

  if (target.width > MAX_DIMENSION || target.height > MAX_DIMENSION || target.width * target.height > MAX_PIXELS) {
    throw new LocalizedError('canvas:canvasImageExpandModel.imageExpansionResultIsTooLargeMaximum', { value1: MAX_DIMENSION, value2: MAX_PIXELS });
  }
  if (!hasExpansion(box, { width: sourceWidth, height: sourceHeight })) {
    throw new LocalizedError('canvas:canvasImageExpandModel.dragImageExpansionFrameOutsideOriginalImage');
  }
  const sourceCanvas = document.createElement('canvas');

  sourceCanvas.width = target.width;
  sourceCanvas.height = target.height;
  const sourceContext = sourceCanvas.getContext('2d');

  if (!sourceContext) {
    throw new LocalizedError('canvas:canvasImageExpandModel.browserDoesNotSupportCanvasD');
  }
  sourceContext.clearRect(0, 0, target.width, target.height);
  sourceContext.drawImage(image, margins.left, margins.top, sourceWidth, sourceHeight);

  const maskCanvas = document.createElement('canvas');

  maskCanvas.width = target.width;
  maskCanvas.height = target.height;
  const maskContext = maskCanvas.getContext('2d');

  if (!maskContext) {
    throw new LocalizedError('canvas:canvasImageExpandModel.browserDoesNotSupportCanvasD');
  }
  maskContext.clearRect(0, 0, target.width, target.height);
  maskContext.fillStyle = '#fff';
  maskContext.fillRect(margins.left, margins.top, sourceWidth, sourceHeight);

  const [sourceBlob, maskBlob] = await Promise.all([canvasBlob(sourceCanvas, signal), canvasBlob(maskCanvas, signal)]);

  return {
    sourceFile: new File([sourceBlob], `padded-source-${Date.now()}.png`, { type: 'image/png' }),
    maskFile: new File([maskBlob], `padded-mask-${Date.now()}.png`, { type: 'image/png' }),
    sourceWidth,
    sourceHeight,
    targetWidth: target.width,
    targetHeight: target.height,
    margins,
  };
}
