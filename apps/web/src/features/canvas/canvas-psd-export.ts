/**
 * Group PSD export implementation based on ag-psd.
 *
 * The export service captures visible leaf items in a group and passes them here; each screenshot becomes a bitmap layer
 * in the PSD. All groups follow the same export rules without requiring extra
 * layer metadata.
 */
import { writePsd } from 'ag-psd';
import type { Layer, Psd } from 'ag-psd';
import { LocalizedError } from '../../shared/i18n';
import { PSD_MIME } from './canvas-export-model';
import type { PsdExportOptions as ServicePsdExportOptions } from './canvas-export-model';

/** Description of a PSD bitmap layer; coordinates are relative to the PSD canvas's top left. */
export interface PsdLayerDescriptor {
  name?: string;
  url?: string;
  bbox?: [number, number, number, number];
  z_index?: number;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  visible?: boolean;
  opacity?: number;
}

/** Calculate layer coverage to obtain fallback PSD canvas dimensions. */
export function computePsdCanvasSize (layers: PsdLayerDescriptor[]): { width: number; height: number } {
  let maxRight = 0;
  let maxBottom = 0;

  for (const descriptor of layers) {
    maxRight = Math.max(maxRight, descriptor.bbox?.[2] ?? (descriptor.x ?? 0) + (descriptor.width ?? 0));
    maxBottom = Math.max(maxBottom, descriptor.bbox?.[3] ?? (descriptor.y ?? 0) + (descriptor.height ?? 0));
  }

  return { width: Math.max(1, Math.ceil(maxRight)), height: Math.max(1, Math.ceil(maxBottom)) };
}

/** Load an image URL into an HTMLCanvasElement so ag-psd can read its pixels. */
async function loadImageCanvas (url: string, width?: number, height?: number): Promise<HTMLCanvasElement> {
  const response = await fetch(url, { mode: 'cors' });

  if (!response.ok) {
    throw new LocalizedError('canvas:canvasPsdExport.layerImageDownloadFailed', { value1: response.status });
  }
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');

  canvas.width = width || bitmap.width;
  canvas.height = height || bitmap.height;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new LocalizedError('canvas:canvasPsdExport.unableToCreateLayerCanvas');
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  return canvas;
}

/** ag-psd opacity uses 0 to 1; also accept service values from 0 to 255. */
function normalizeOpacity (value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  const normalized = value > 1 ? value / 255 : value;

  return Math.min(1, Math.max(0, normalized));
}

async function buildPsdLayer (descriptor: PsdLayerDescriptor, index: number): Promise<Layer> {
  const left = descriptor.bbox?.[0] ?? descriptor.x ?? 0;
  const top = descriptor.bbox?.[1] ?? descriptor.y ?? 0;
  const width = descriptor.bbox ? descriptor.bbox[2] - descriptor.bbox[0] : descriptor.width ?? 0;
  const height = descriptor.bbox ? descriptor.bbox[3] - descriptor.bbox[1] : descriptor.height ?? 0;
  const layer: Layer = {
    name: descriptor.name ?? `layer-${index + 1}`,
    left,
    top,
    right: left + width,
    bottom: top + height,
    hidden: descriptor.visible === false,
  };

  if (typeof descriptor.opacity === 'number') {
    layer.opacity = normalizeOpacity(descriptor.opacity);
  }
  if (descriptor.url) {
    layer.canvas = await loadImageCanvas(descriptor.url, width, height);
  }

  return layer;
}

/** PSD export options. */
type PsdExportOptions = ServicePsdExportOptions & {
  /** Custom canvas size; derive it from layer coverage when omitted. */
  canvasSize?: { width: number; height: number };
}

/** Export screenshot layers as a PSD Blob. */
export async function exportPsdBlob (
  layers: PsdLayerDescriptor[],
  options: PsdExportOptions = {},
): Promise<Blob> {
  if (layers.length === 0) {
    throw new LocalizedError('canvas:canvasPsdExport.thereAreNoExportableLayersUnderGroup');
  }
  const canvasSize = options.canvasSize ?? computePsdCanvasSize(layers);
  const children = await Promise.all(
    [...layers]
      .sort((a, b) => (a.z_index ?? 0) - (b.z_index ?? 0))
      .map((descriptor, index) => buildPsdLayer(descriptor, index)),
  );

  const flatCanvas = document.createElement('canvas');

  flatCanvas.width = canvasSize.width;
  flatCanvas.height = canvasSize.height;
  const context = flatCanvas.getContext('2d');

  if (!context) {
    throw new LocalizedError('canvas:canvasPsdExport.unableToCreatePsdPreviewCanvas');
  }
  for (const layer of children) {
    if (!layer.hidden && layer.canvas) {
      context.drawImage(layer.canvas, layer.left ?? 0, layer.top ?? 0);
    }
  }

  const psd: Psd = {
    width: canvasSize.width,
    height: canvasSize.height,
    bitsPerChannel: 8,
    colorMode: 3,
    canvas: flatCanvas,
    children,
  };
  const buffer = writePsd(psd);

  return new Blob([buffer], { type: PSD_MIME });
}
