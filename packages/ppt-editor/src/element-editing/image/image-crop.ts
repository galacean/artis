import { PPTElementEditError } from '../../types';
import { rootSVG, SVG_NAMESPACE } from '../svg-elements';

const DRAWINGML_MIN = -2147483648;
const DRAWINGML_MAX = 2147483647;
const ORIGINAL_ASPECTS = 'data-ppt-editor-image-crop-aspects';
const XLINK = 'http://www.w3.org/1999/xlink';
const IDENTITY_CROP: ImageCropRect = { x: 0, y: 0, width: 1, height: 1 };
const naturalDimensionsCache = new Map<string, { width: number; height: number }>();
const EDITOR_CROP_WRAPPER_ATTRIBUTES = new Set([
  'x', 'y', 'width', 'height', 'overflow', 'preserveAspectRatio', 'viewBox',
  'transform', 'data-pptx-crop',
]);
const PICTURE_METADATA_ATTRIBUTES = [
  'data-pptx-shape-id', 'data-pptx-shape-scope', 'data-pptx-shape-name',
] as const;

type CropOrigin = { aspect: string | null; base: ImageCropRect };
type StoredCropOrigin = string | null | CropOrigin;
const originalAspect = new WeakMap<Element, CropOrigin>();

function originalAspects(root: Element): Record<string, StoredCropOrigin> {
  const raw = root.getAttribute(ORIGINAL_ASPECTS);

  if (raw === null || raw === '') {return Object.create(null) as Record<string, StoredCropOrigin>;}
  let value: unknown;

  try {
    value = JSON.parse(raw);
  } catch {
    throw new PPTElementEditError('VALUE', '图片裁剪记录无效，无法安全修改');
  }
  const valid = (item: unknown): boolean => {
    if (item === null || typeof item === 'string') {return true;}
    if (!item || typeof item !== 'object' || Array.isArray(item)) {return false;}
    const record = item as Partial<CropOrigin>;
    const base = record.base;

    return (record.aspect === null || typeof record.aspect === 'string') &&
      !!base && typeof base === 'object' && !Array.isArray(base) &&
      [base.x, base.y, base.width, base.height].every(number => typeof number === 'number' && Number.isFinite(number)) &&
      base.width > 0 && base.height > 0;
  };

  if (value === null || typeof value !== 'object' || Array.isArray(value) || Object.values(value).some(item => !valid(item))) {throw new PPTElementEditError('VALUE', '图片裁剪记录无效，无法安全修改');}

  return Object.assign(Object.create(null), value) as Record<string, StoredCropOrigin>;
}

function cropOrigin(image: Element): CropOrigin | undefined {
  const root = rootSVG(image);

  if (root && image.id) {
    const values = originalAspects(root);

    if (Object.prototype.hasOwnProperty.call(values, image.id)) {
      const value = values[image.id];

      return value === null || typeof value === 'string' ? { aspect: value, base: IDENTITY_CROP } : value;
    }
  }

  return originalAspect.get(image);
}

/** Restore only this image's crop record while retaining records for other images. */
export function captureImageCropOrigin(image: Element): () => void {
  const root = rootSVG(image);
  const id = image.id;
  const raw = root?.getAttribute(ORIGINAL_ASPECTS) ?? null;
  const values = root && id ? originalAspects(root) : undefined;
  const hasEntry = !!values && Object.prototype.hasOwnProperty.call(values, id);
  const entry = hasEntry ? structuredClone(values[id]) : undefined;
  const weakEntry = originalAspect.get(image);

  return () => {
    if (weakEntry) {originalAspect.set(image, weakEntry);} else {originalAspect.delete(image);}
    if (!root || !id || !values) {return;}
    const current = originalAspects(root);

    if (hasEntry) {current[id] = structuredClone(entry!);} else {delete current[id];}
    if (!Object.keys(current).length) {root.removeAttribute(ORIGINAL_ASPECTS);} else if (raw !== null && JSON.stringify(current) === JSON.stringify(values)) {root.setAttribute(ORIGINAL_ASPECTS, raw);} else {root.setAttribute(ORIGINAL_ASPECTS, JSON.stringify(current));}
  };
}

function writeCropOrigin(image: Element, record: CropOrigin): void {
  originalAspect.set(image, record);
  const root = rootSVG(image);

  if (!root || !image.id) {return;}
  const values = originalAspects(root);
  const base = record.base;
  const identity = base.x === 0 && base.y === 0 && base.width === 1 && base.height === 1;

  values[image.id] = identity ? record.aspect : record;
  root.setAttribute(ORIGINAL_ASPECTS, JSON.stringify(values));
}

function rememberOriginalAspect(image: Element, base: ImageCropRect): void {
  writeCropOrigin(image, { aspect: image.getAttribute('preserveAspectRatio'), base });
}

function restoreOriginalAspect(image: Element): string | null {
  const root = rootSVG(image);

  if (root && image.id) {
    const values = originalAspects(root);

    if (Object.prototype.hasOwnProperty.call(values, image.id)) {
      const value = values[image.id];
      const aspect = value === null || typeof value === 'string' ? value : value.aspect;

      delete values[image.id];
      if (Object.keys(values).length) {root.setAttribute(ORIGINAL_ASPECTS, JSON.stringify(values));} else {root.removeAttribute(ORIGINAL_ASPECTS);}

      return aspect;
    }
  }

  return originalAspect.has(image) ? originalAspect.get(image)!.aspect : 'none';
}

export type ImageCropRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export function imageCropWrapper(image: Element): SVGSVGElement | undefined {
  const parent = image.parentElement as Element | null;

  if (
    image.localName !== 'image' ||
    parent?.localName !== 'svg' ||
    (parent as unknown as SVGSVGElement).ownerSVGElement === null ||
    parent.childElementCount !== 1 ||
    !parent.hasAttribute('viewBox')
  ) {return undefined;}

  return parent as unknown as SVGSVGElement;
}

export function imageCropViewBox(wrapper: Element): ImageCropRect | undefined {
  const values = (wrapper.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).filter(Boolean).map(Number);

  if (values.length !== 4 || values.some(value => !Number.isFinite(value)) || values[2] <= 0 || values[3] <= 0) {return undefined;}

  return { x: values[0], y: values[1], width: values[2], height: values[3] };
}

export function readImageCrop(image: Element): ImageCropRect {
  const wrapper = imageCropWrapper(image);

  return (
    (wrapper && imageCropViewBox(wrapper)) ?? {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    }
  );
}

export function readImageCropControl(image: Element): ImageCropRect {
  const wrapper = imageCropWrapper(image);

  if (!wrapper) {return { ...IDENTITY_CROP };}
  const crop = readImageCrop(image);
  const base = cropOrigin(image)?.base ?? IDENTITY_CROP;

  return {
    x: (crop.x - base.x) / base.width,
    y: (crop.y - base.y) / base.height,
    width: crop.width / base.width,
    height: crop.height / base.height,
  };
}

function normalizedAspect(value: string | null): string {
  return (value === null || value === '' ? 'xMidYMid meet' : value).trim().replace(/^defer\s+/, '');
}

function fitBaseForDimensions(
  value: string | null,
  width: number,
  height: number,
  source: { width: number; height: number },
): ImageCropRect {
  const aspect = normalizedAspect(value);

  if (aspect === 'none') {return { ...IDENTITY_CROP };}
  const match = /^x(Min|Mid|Max)Y(Min|Mid|Max)(?:\s+(meet|slice))?$/.exec(aspect);

  if (!match) {throw new PPTElementEditError('VALUE', '图片适配方式无法映射到裁剪范围');}
  if (![width, height, source.width, source.height].every(number => Number.isFinite(number) && number > 0)) {throw new PPTElementEditError('VALUE', '图片尺寸无效，无法调整裁剪');}
  const sx = width / source.width;
  const sy = height / source.height;
  const scale = match[3] === 'slice' ? Math.max(sx, sy) : Math.min(sx, sy);
  const shownWidth = source.width * scale;
  const shownHeight = source.height * scale;
  const fraction = (position: string) => position === 'Min' ? 0 : position === 'Mid' ? 0.5 : 1;

  return {
    x: -((width - shownWidth) * fraction(match[1])) / shownWidth,
    y: -((height - shownHeight) * fraction(match[2])) / shownHeight,
    width: width / shownWidth,
    height: height / shownHeight,
  };
}

function originalFitBase(image: Element, width: number, height: number): ImageCropRect {
  const aspect = image.getAttribute('preserveAspectRatio');

  if (normalizedAspect(aspect) === 'none') {return { ...IDENTITY_CROP };}
  const view = image.ownerDocument.defaultView;
  const direct = image.getAttribute('href');
  const href = direct === null || direct === '' ? image.getAttributeNS(XLINK, 'href') : direct;

  if (!view || href === null || href === '') {throw new PPTElementEditError('VALUE', '无法读取图片尺寸');}

  // Try synchronous data: URI parsing first (no async Image loading needed)
  if (href.startsWith('data:')) {
    const cachedData = naturalDimensionsCache.get(href);

    if (cachedData) {
      return fitBaseForDimensions(aspect, width, height, cachedData);
    }
    const parsed = parseDataUriImageDimensions(href);

    if (parsed) {
      naturalDimensionsCache.set(href, parsed);

      return fitBaseForDimensions(aspect, width, height, parsed);
    }
  }

  const probe = new view.Image();
  const crossOrigin = image.getAttribute('crossorigin');

  if (crossOrigin !== null) {probe.crossOrigin = crossOrigin;}
  // Attach load listener BEFORE setting src so uncached images cache once decoded.
  probe.addEventListener?.('load', () => {
    if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
      naturalDimensionsCache.set(href, { width: probe.naturalWidth, height: probe.naturalHeight });
    }
  }, { once: true });
  probe.src = href;
  if (probe.complete && probe.naturalWidth > 0 && probe.naturalHeight > 0) {
    return fitBaseForDimensions(aspect, width, height, { width: probe.naturalWidth, height: probe.naturalHeight });
  }
  const cached = naturalDimensionsCache.get(href);

  if (cached) {
    return fitBaseForDimensions(aspect, width, height, cached);
  }
  throw new PPTElementEditError('VALUE', '图片尺寸尚未加载，请稍后重试');
}

function mappedCrop(crop: ImageCropRect, base: ImageCropRect): ImageCropRect {
  return {
    x: base.x + crop.x * base.width,
    y: base.y + crop.y * base.height,
    width: crop.width * base.width,
    height: crop.height * base.height,
  };
}

function drawingMLCrop(crop: ImageCropRect): number[] {
  const source = [
    crop.x * 100000,
    crop.y * 100000,
    (1 - crop.x - crop.width) * 100000,
    (1 - crop.y - crop.height) * 100000,
  ];

  return source.map(value => {
    const lower = Math.floor(value);

    return value - lower === 0.5 ? (lower % 2 === 0 ? lower : lower + 1) : Math.round(value);
  });
}

function validCrop(crop: ImageCropRect): void {
  if (![crop.x, crop.y, crop.width, crop.height].every(Number.isFinite) || crop.width <= 0 || crop.height <= 0) {throw new PPTElementEditError('VALUE', '裁剪区域必须是有效宽高');}
  const rounded = drawingMLCrop(crop);

  if (
    rounded.some(value => value < DRAWINGML_MIN || value > DRAWINGML_MAX) ||
    rounded[0] + rounded[2] >= 100000 ||
    rounded[1] + rounded[3] >= 100000
  ) {throw new PPTElementEditError('VALUE', '裁剪区域无法映射为 PowerPoint srcRect');}
}

function cropViewBox(crop: ImageCropRect): string {
  const values = [crop.x, crop.y, crop.width, crop.height].map(value => Number(value.toFixed(8)));
  const roundedCrop = { x: values[0], y: values[1], width: values[2], height: values[3] };

  validCrop(roundedCrop);

  return values.join(' ');
}

/** Determine if recalculating cropping and adaptation to the baseline is necessary after changing the image. */
export function requiresPPTImageCropFitRebase(image: Element): boolean {
  if (!imageCropWrapper(image)) {return false;}
  const origin = cropOrigin(image);

  return !!origin && normalizedAspect(origin.aspect) !== 'none';
}

export function planImageCropFitRebase(image: Element, source: { width: number; height: number }): {
  before: ImageCropRect;
  after: ImageCropRect;
  apply: () => void;
} {
  const wrapper = imageCropWrapper(image);
  const origin = cropOrigin(image);

  if (!wrapper || !origin) {throw new PPTElementEditError('TARGET', '当前图片没有可调整的裁剪基准');}
  const base = fitBaseForDimensions(origin.aspect, Number(wrapper.getAttribute('width')), Number(wrapper.getAttribute('height')), source);
  const before = readImageCrop(image);
  const actual = mappedCrop(readImageCropControl(image), base);

  validCrop(actual);
  const viewBox = cropViewBox(actual);
  const [x, y, width, height] = viewBox.split(' ').map(Number);

  return {
    before,
    after: { x, y, width, height },
    apply: () => {
      writeCropOrigin(image, { aspect: origin.aspect, base });
      wrapper.setAttribute('viewBox', viewBox);
    },
  };
}

function restoreFromWrapper(image: Element, wrapper: SVGSVGElement): void {
  const parent = wrapper.parentElement;

  if (!parent) {throw new PPTElementEditError('TARGET', '裁剪容器没有父级');}
  if (wrapper.id && image.id) {
    throw new PPTElementEditError('VALUE', '图片和裁剪容器各有独立标识，无法安全清除裁剪');
  }
  for (const attribute of Array.from(wrapper.attributes)) {
    if (attribute.name === 'id' || EDITOR_CROP_WRAPPER_ATTRIBUTES.has(attribute.name)) {continue;}
    if (!PICTURE_METADATA_ATTRIBUTES.includes(attribute.name as (typeof PICTURE_METADATA_ATTRIBUTES)[number])) {
      throw new PPTElementEditError('VALUE', `裁剪容器包含无法安全迁移的属性 ${attribute.name}`);
    }
    const current = image.getAttribute(attribute.name);

    if (current !== null && current !== attribute.value) {
      throw new PPTElementEditError('VALUE', `图片和裁剪容器的 ${attribute.name} 不一致`);
    }
  }
  if (wrapper.id) {image.id = wrapper.id;}
  for (const name of PICTURE_METADATA_ATTRIBUTES) {
    const value = wrapper.getAttribute(name);

    if (value !== null) {image.setAttribute(name, value);}
  }
  for (const [name, value] of [
    ['x', wrapper.getAttribute('x')],
    ['y', wrapper.getAttribute('y')],
    ['width', wrapper.getAttribute('width')],
    ['height', wrapper.getAttribute('height')],
    ['preserveAspectRatio', restoreOriginalAspect(image)],
    ['transform', wrapper.getAttribute('transform')],
  ] as const) {
    if (value === null) {image.removeAttribute(name);} else {image.setAttribute(name, value);}
  }
  parent.insertBefore(image, wrapper);
  wrapper.remove();
}

export function setImageCrop(image: Element, crop: ImageCropRect): void {
  if (image.localName !== 'image') {throw new PPTElementEditError('TARGET', '只有图片可以裁剪');}
  validCrop(crop);
  const wrapper = imageCropWrapper(image);
  const full =
    Math.abs(crop.x) < 1e-9 &&
    Math.abs(crop.y) < 1e-9 &&
    Math.abs(crop.width - 1) < 1e-9 &&
    Math.abs(crop.height - 1) < 1e-9;

  if (full) {
    if (wrapper) {restoreFromWrapper(image, wrapper);}

    return;
  }

  let target = wrapper;
  let actual: ImageCropRect;
  let viewBox: string;

  if (!target) {
    const parent = image.parentElement;

    if (!parent) {throw new PPTElementEditError('TARGET', '图片没有可裁剪父级');}
    const box = {
      x: Number(image.getAttribute('x') ?? 0),
      y: Number(image.getAttribute('y') ?? 0),
      width: Number(image.getAttribute('width') ?? 0),
      height: Number(image.getAttribute('height') ?? 0),
    };

    if (![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0) {throw new PPTElementEditError('VALUE', '图片位置和尺寸必须是有效数值');}
    const base = originalFitBase(image, box.width, box.height);

    actual = mappedCrop(crop, base);
    validCrop(actual);
    viewBox = cropViewBox(actual);
    target = image.ownerDocument.createElementNS<'svg'>(SVG_NAMESPACE, 'svg');
    target.setAttribute('x', String(Number(box.x.toFixed(6))));
    target.setAttribute('y', String(Number(box.y.toFixed(6))));
    target.setAttribute('width', String(Number(box.width.toFixed(6))));
    target.setAttribute('height', String(Number(box.height.toFixed(6))));
    target.setAttribute('overflow', 'hidden');
    target.setAttribute('preserveAspectRatio', 'none');
    const clipPath =
      image.getAttribute('clip-path')?.trim() ||
      (image as SVGElement).style?.getPropertyValue('clip-path')?.trim() ||
      '';

    if (clipPath && clipPath.toLowerCase() !== 'none') {
      target.setAttribute('data-pptx-crop', '1');
    }
    rememberOriginalAspect(image, base);
    if (image.hasAttribute('transform')) {target.setAttribute('transform', image.getAttribute('transform')!);}
    parent.insertBefore(target, image);
    target.append(image);
    image.setAttribute('x', '0');
    image.setAttribute('y', '0');
    image.setAttribute('width', '1');
    image.setAttribute('height', '1');
    image.setAttribute('preserveAspectRatio', 'none');
    image.removeAttribute('transform');
  } else {
    actual = mappedCrop(crop, cropOrigin(image)?.base ?? IDENTITY_CROP);
    validCrop(actual);
    viewBox = cropViewBox(actual);
  }
  target.setAttribute('viewBox', viewBox);
}

export function cropGeometryCarrier(image: Element): Element {
  return imageCropWrapper(image) ?? image;
}
/** Launch a non-throwing background warm probe so dimensions are cached
 *  for subsequent calls (e.g. when the user starts dragging a crop handle). */
export function warmImageDimensions(image: Element): void {
  const view = image.ownerDocument.defaultView;
  const direct = image.getAttribute('href');
  const href = direct === null || direct === '' ? image.getAttributeNS(XLINK, 'href') : direct;

  if (!view || href === null || href === '' || naturalDimensionsCache.has(href)) {return;}
  if (href.startsWith('data:')) {
    const parsed = parseDataUriImageDimensions(href);

    if (parsed) {naturalDimensionsCache.set(href, parsed);}

    return;
  }
  const probe = new view.Image();
  const crossOrigin = image.getAttribute('crossorigin');

  if (crossOrigin !== null) {probe.crossOrigin = crossOrigin;}
  probe.addEventListener?.('load', () => {
    if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
      naturalDimensionsCache.set(href, { width: probe.naturalWidth, height: probe.naturalHeight });
    }
  }, { once: true });
  probe.src = href;
  if (probe.complete && probe.naturalWidth > 0 && probe.naturalHeight > 0) {
    naturalDimensionsCache.set(href, { width: probe.naturalWidth, height: probe.naturalHeight });
  }
}
/**
 * Synchronous binary header dimension extractor for data: URIs.
 * Supports PNG, GIF, JPEG, WebP, and SVG (data:image/svg+xml).
 */
function decodeBase64DataUri(href: string): Uint8Array | null {
  const comma = href.indexOf(',');

  if (comma < 0) {return null;}
  const header = href.slice(0, comma);

  if (!header.includes(';base64')) {return null;}
  const encoded = href.slice(comma + 1);

  try {
    const raw = atob(encoded);
    const bytes = new Uint8Array(raw.length);

    for (let i = 0; i < raw.length; i++) {bytes[i] = raw.charCodeAt(i);}

    return bytes;
  } catch {
    return null;
  }
}
function parseSvgPositiveLength(raw: string | null): number | undefined {
  if (!raw) {return undefined;}
  const trimmed = raw.trim();

  if (trimmed.endsWith('%')) {return undefined;}
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:px)?$/i.exec(trimmed);
  const value = match ? Number(match[1]) : NaN;

  return Number.isFinite(value) && value > 0 ? value : undefined;
}
function decodeSvgDataUri(href: string): { width: number; height: number } | undefined {
  const comma = href.indexOf(',');

  if (comma < 0) {return undefined;}
  const header = href.slice(0, comma);
  const isBase64 = header.includes(';base64');
  let raw: string;

  try {
    if (isBase64) {
      raw = atob(href.slice(comma + 1));
    } else {
      raw = decodeURIComponent(href.slice(comma + 1));
    }
  } catch {
    return undefined;
  }
  const svgDoc = new DOMParser().parseFromString(raw, 'image/svg+xml');
  const root = svgDoc.documentElement;

  if (!root || root.localName !== 'svg') {return undefined;}
  const w = parseSvgPositiveLength(root.getAttribute('width'));
  const h = parseSvgPositiveLength(root.getAttribute('height'));

  if (w !== undefined && h !== undefined) {
    return { width: w, height: h };
  }
  const vb = root.getAttribute('viewBox');

  if (vb) {
    const parts = vb.trim().split(/[\s,]+/).map(Number);

    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
      return { width: parts[2], height: parts[3] };
    }
  }

  return undefined;
}
function parseDataUriImageDimensions(href: string): { width: number; height: number } | undefined {
  // SVG
  if (href.startsWith('data:image/svg+xml')) {
    return decodeSvgDataUri(href);
  }
  // Binary formats need the raw bytes
  const bytes = decodeBase64DataUri(href);

  if (!bytes || bytes.length < 10) {return undefined;}

  // PNG: 8-byte signature (89 50 4E 47 0D 0A 1A 0A), 4-byte length, 4-byte 'IHDR', then uint32BE width/height
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 &&
    bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A &&
    bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52
  ) {
    const width = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
    const height = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;

    return width > 0 && height > 0 ? { width, height } : undefined;
  }

  // GIF87a / GIF89a
  if (
    bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 &&
    bytes[3] === 0x38 && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
  ) {
    const width = bytes[6] | (bytes[7] << 8);
    const height = bytes[8] | (bytes[9] << 8);

    return width > 0 && height > 0 ? { width, height } : undefined;
  }

  // JPEG: scan markers for SOF0 (0xC0), SOF1 (0xC1), SOF2 (0xC2), SOF3 (0xC3)
  if (bytes[0] === 0xFF && bytes[1] === 0xD8) {
    let i = 2;

    while (i + 3 < bytes.length) {
      if (bytes[i] !== 0xFF) {break;}
      while (i < bytes.length && bytes[i] === 0xFF) {i++;}
      if (i >= bytes.length) {break;}
      const marker = bytes[i++];

      // Standalone markers without length field (RST0..RST7, SOI, EOI, TEM)
      if ((marker >= 0xD0 && marker <= 0xD9) || marker === 0x01) {continue;}
      if (i + 1 >= bytes.length) {break;}
      const segmentLength = (bytes[i] << 8) | bytes[i + 1];

      if (segmentLength < 2 || i + segmentLength > bytes.length) {break;}
      if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2 || marker === 0xC3) {
        if (segmentLength < 7) {break;}
        const height = (bytes[i + 3] << 8) | bytes[i + 4];
        const width = (bytes[i + 5] << 8) | bytes[i + 6];

        return width > 0 && height > 0 ? { width, height } : undefined;
      }
      i += segmentLength;
    }

    return undefined;
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 16 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    const chunkType = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);

    // VP8 (lossy): 20..22 frame tag, 23..25 start code 9D 01 2A, 26..27 width, 28..29 height
    if (
      chunkType === 'VP8 ' && bytes.length >= 30 &&
      bytes[23] === 0x9D && bytes[24] === 0x01 && bytes[25] === 0x2A
    ) {
      const width = (bytes[26] | (bytes[27] << 8)) & 0x3FFF;
      const height = (bytes[28] | (bytes[29] << 8)) & 0x3FFF;

      return width > 0 && height > 0 ? { width, height } : undefined;
    }
    // VP8L (lossless): byte 20 signature 0x2F, bytes 21..24 pack 14-bit (width-1) + 14-bit (height-1)
    if (chunkType === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2F) {
      const bits = (bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24)) >>> 0;
      const width = (bits & 0x3FFF) + 1;
      const height = ((bits >>> 14) & 0x3FFF) + 1;

      return width > 0 && height > 0 ? { width, height } : undefined;
    }
    // VP8X (extended): 20..23 flags, 24..26 (width-1) 24-bit LE, 27..29 (height-1) 24-bit LE
    if (chunkType === 'VP8X' && bytes.length >= 30) {
      const width = (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1;
      const height = (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) + 1;

      return width > 0 && height > 0 ? { width, height } : undefined;
    }

    return undefined;
  }

  return undefined;
}
export { naturalDimensionsCache, parseDataUriImageDimensions };
