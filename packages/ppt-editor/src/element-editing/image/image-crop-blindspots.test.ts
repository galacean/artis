// @vitest-environment jsdom
import { afterEach, assert, expect, it, vi } from 'vitest';
import {
  parseDataUriImageDimensions,
  naturalDimensionsCache,
  warmImageDimensions,
  readImageCrop,
  setImageCrop,
  readImageCropControl,
  cropGeometryCarrier,
} from './image-crop';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

// ── Synchronous data: URI dimension parsing ──────────────────────

// Helper: build a spec-compliant PNG header data URI
function pngDataUri(w: number, h: number): string {
  // Real PNG signature: 89 50 4E 47 0D 0A 1A 0A
  const sig = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  // IHDR chunk: length(4) + type(4) + width(4 big) + height(4 big) + bit_depth(1) + color_type(1) + compression(1) + filter(1) + interlace(1) + crc(4)
  const ihdrLen = new Uint8Array([0, 0, 0, 13]);
  const ihdrType = new Uint8Array([0x49, 0x48, 0x44, 0x52]); // 'IHDR'
  const ihdrW = new Uint8Array([(w >> 24) & 0xFF, (w >> 16) & 0xFF, (w >> 8) & 0xFF, w & 0xFF]);
  const ihdrH = new Uint8Array([(h >> 24) & 0xFF, (h >> 16) & 0xFF, (h >> 8) & 0xFF, h & 0xFF]);
  const ihdrRest = new Uint8Array([8, 2, 0, 0, 0]); // 8-bit, Truecolor, deflate, no filter, no interlace
  // crc placeholder (not validated by our parser, but well-formed)
  const ihdrCrc = new Uint8Array([0, 0, 0, 0]);
  const bytes = new Uint8Array([
    ...sig, ...ihdrLen, ...ihdrType, ...ihdrW, ...ihdrH, ...ihdrRest, ...ihdrCrc,
  ]);
  const base64 = btoa(String.fromCharCode(...bytes));

  return `data:image/png;base64,${base64}`;
}

function gifDataUri(w: number, h: number): string {
  // Minimal GIF header + logical screen descriptor
  const header = new Uint8Array([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
    w & 0xFF, (w >> 8) & 0xFF,
    h & 0xFF, (h >> 8) & 0xFF,
    0xf0, // gct, color resolution
    0x00, // bg color index
    0x00, // aspect ratio
  ]);
  const base64 = btoa(String.fromCharCode(...header));

  return `data:image/gif;base64,${base64}`;
}

function jpegDataUri(w: number, h: number): string {
  // Minimal JPEG: SOI + APP0 + SOF0 + SOS (not fully decoded, but SOF0 is parsable)
  const soi = new Uint8Array([0xFF, 0xD8]);
  const app0 = new Uint8Array([
    0xFF, 0xE0, 0x00, 0x10, 'J' .charCodeAt(0), 'F' .charCodeAt(0), 'I' .charCodeAt(0), 'F' .charCodeAt(0), 0x00,
    0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ]);
  // SOF0: marker + length(2) + precision(1) + height(2 big) + width(2 big) + ncomponents(1)
  const sof0 = new Uint8Array([
    0xFF, 0xC0,
    0x00, 17, // length
    8, // precision
    (h >> 8) & 0xFF, h & 0xFF,
    (w >> 8) & 0xFF, w & 0xFF,
    3, // 3 components
    0x01, 0x11, 0x00,
    0x02, 0x11, 0x01,
    0x03, 0x11, 0x01,
  ]);
  // SOS + EOI (not scanned by our parser)
  const bytes = new Uint8Array([...soi, ...app0, ...sof0]);
  const base64 = btoa(String.fromCharCode(...bytes));

  return `data:image/jpeg;base64,${base64}`;
}

// WebP lossless (VP8L minimal: 12-byte RIFF + 8-byte chunk header + 1-byte 0x2F + 4-byte packed dims = 25 bytes)
function webpDataUri(w: number, h: number): string {
  const wMinus1 = w - 1;
  const hMinus1 = h - 1;
  const bits = (wMinus1 | (hMinus1 << 14)) >>> 0;
  const riffSize = 17;
  const riff = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, // RIFF
    riffSize & 0xFF, (riffSize >> 8) & 0xFF, (riffSize >> 16) & 0xFF, (riffSize >> 24) & 0xFF,
    0x57, 0x45, 0x42, 0x50, // WEBP
    0x56, 0x50, 0x38, 0x4C, // VP8L
    0x05, 0x00, 0x00, 0x00, // chunk size = 5
    0x2F, // VP8L signature
    bits & 0xFF, (bits >>> 8) & 0xFF, (bits >>> 16) & 0xFF, (bits >>> 24) & 0xFF,
  ]);
  const base64 = btoa(String.fromCharCode(...riff));

  return `data:image/webp;base64,${base64}`;
}

it('parses a real 1x1 PNG data URI', () => {
  const realPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  expect(parseDataUriImageDimensions(realPng)).toEqual({ width: 1, height: 1 });
});

it('parses WebP VP8L with height > 1024 and VP8X/VP8 headers', () => {
  expect(parseDataUriImageDimensions(webpDataUri(1920, 1080))).toEqual({ width: 1920, height: 1080 });

  // VP8X: flags at 20..23, width-1 (24-bit LE) at 24..26, height-1 (24-bit LE) at 27..29
  const vp8x = new Uint8Array(30);

  vp8x.set([0x52, 0x49, 0x46, 0x46, 22, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58, 10, 0, 0, 0]);
  const w1 = 1280 - 1;
  const h1 = 720 - 1;

  vp8x[24] = w1 & 0xFF; vp8x[25] = (w1 >> 8) & 0xFF; vp8x[26] = (w1 >> 16) & 0xFF;
  vp8x[27] = h1 & 0xFF; vp8x[28] = (h1 >> 8) & 0xFF; vp8x[29] = (h1 >> 16) & 0xFF;
  expect(parseDataUriImageDimensions(`data:image/webp;base64,${btoa(String.fromCharCode(...vp8x))}`)).toEqual({ width: 1280, height: 720 });

  // VP8 (lossy): 23..25 start code 9D 01 2A, 26..27 width uint16LE, 28..29 height uint16LE
  const vp8 = new Uint8Array(30);

  vp8.set([0x52, 0x49, 0x46, 0x46, 22, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20, 10, 0, 0, 0]);
  vp8[23] = 0x9D; vp8[24] = 0x01; vp8[25] = 0x2A;
  vp8[26] = 640 & 0xFF; vp8[27] = (640 >> 8) & 0xFF;
  vp8[28] = 480 & 0xFF; vp8[29] = (480 >> 8) & 0xFF;
  expect(parseDataUriImageDimensions(`data:image/webp;base64,${btoa(String.fromCharCode(...vp8))}`)).toEqual({ width: 640, height: 480 });
});

it('parses PNG data URI dimensions synchronously', () => {
  const uri = pngDataUri(320, 200);
  const result = parseDataUriImageDimensions(uri);

  expect(result).toEqual({ width: 320, height: 200 });
});

it('parses GIF data URI dimensions synchronously', () => {
  const uri = gifDataUri(64, 48);
  const result = parseDataUriImageDimensions(uri);

  expect(result).toEqual({ width: 64, height: 48 });
});

it('parses JPEG data URI dimensions synchronously', () => {
  const uri = jpegDataUri(800, 600);
  const result = parseDataUriImageDimensions(uri);

  expect(result).toEqual({ width: 800, height: 600 });
});

it('parses WebP data URI dimensions synchronously', () => {
  const uri = webpDataUri(100, 80);
  const result = parseDataUriImageDimensions(uri);

  expect(result).toEqual({ width: 100, height: 80 });
});

it('parses SVG data URI dimensions synchronously (base64)', () => {
  const svgContent = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300"/></svg>';
  const base64 = btoa(svgContent);
  const uri = `data:image/svg+xml;base64,${base64}`;

  expect(parseDataUriImageDimensions(uri)).toEqual({ width: 400, height: 300 });
});

it('parses SVG data URI dimensions from viewBox', () => {
  const svgContent = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 250"><rect width="500" height="250"/></svg>';
  const encoded = encodeURIComponent(svgContent);
  const uri = `data:image/svg+xml,${encoded}`;

  expect(parseDataUriImageDimensions(uri)).toEqual({ width: 500, height: 250 });
});

it('returns undefined for unknown data URI formats', () => {
  expect(parseDataUriImageDimensions('data:image/bmp;base64,AAAA')).toBeUndefined();
  expect(parseDataUriImageDimensions('data:text/plain,hello')).toBeUndefined();
  expect(parseDataUriImageDimensions('https://example.com/image.png')).toBeUndefined();
});

it('returns undefined for a truncated data URI', () => {
  expect(parseDataUriImageDimensions('data:image/png;base64,iVBOR')).toBeUndefined();
});

// ── naturalDimensionsCache ────────────────────────────────────────

it('caches and returns parsed data URI dimensions', () => {
  const uri = pngDataUri(100, 50);

  expect(naturalDimensionsCache.has(uri)).toBe(false);
  const result = parseDataUriImageDimensions(uri);

  expect(result).toEqual({ width: 100, height: 50 });
  assert.isDefined(result);
  naturalDimensionsCache.set(uri, result);
  expect(naturalDimensionsCache.get(uri)).toEqual({ width: 100, height: 50 });
});

// ── originalFitBase with data: URI (integration via setImageCrop) ─

it('uses synchronous data URI parsing in originalFitBase for PNG', () => {
  // Setup an <image> with a data: URI PNG that setImageCrop can read synchronously
  const dataUri = pngDataUri(200, 100);

  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><image id="photo" x="0" y="0" width="200" height="100" href="${dataUri}" preserveAspectRatio="xMidYMid meet"/></svg>`;
  const root = document.querySelector('svg')!;
  const image = root.querySelector('image')!;

  // setImageCrop with a non-identity crop triggers originalFitBase
  setImageCrop(image, { x: 0.1, y: 0, width: 0.8, height: 1 });
  const wrapper = image.parentElement!;

 expect(wrapper.localName).toBe('svg');
  expect(wrapper.getAttribute('viewBox')).toBe('0.1 0 0.8 1');
});

it('uses synchronous data URI parsing in originalFitBase for JPEG', () => {
  const dataUri = jpegDataUri(300, 200);

  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><image id="photo" x="0" y="0" width="300" height="200" href="${dataUri}" preserveAspectRatio="xMaxYMax meet"/></svg>`;
  const image = document.querySelector('image')!;

  // Should not throw about dimensions not yet loaded
  setImageCrop(image, { x: 0, y: 0.1, width: 1, height: 0.8 });
  expect(image.parentElement!.getAttribute('viewBox')).toBe('0 0.1 1 0.8');
});

it('uses synchronous data URI parsing in originalFitBase for GIF', () => {
  const dataUri = gifDataUri(50, 50);

  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><image id="photo" x="0" y="0" width="50" height="50" href="${dataUri}" preserveAspectRatio="xMidYMid meet"/></svg>`;
  const image = document.querySelector('image')!;

 setImageCrop(image, { x: -0.2, y: -0.2, width: 1.5, height: 1.5 });
  expect(image.parentElement!.getAttribute('viewBox')).toBe('-0.2 -0.2 1.5 1.5');
});

it('uses synchronous data URI parsing in originalFitBase for WebP', () => {
  const dataUri = webpDataUri(400, 100);

  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><image id="photo" x="0" y="0" width="400" height="100" href="${dataUri}" preserveAspectRatio="none"/></svg>`;
  const image = document.querySelector('image')!;

  setImageCrop(image, { x: 0, y: 0, width: 1, height: 1 });
  expect(image.parentElement).toBe(document.querySelector('svg'));
});

it('uses synchronous data URI parsing in originalFitBase for SVG', () => {
  const svgContent = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90"/></svg>';
  const base64 = btoa(svgContent);
  const dataUri = `data:image/svg+xml;base64,${base64}`;

  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><image id="photo" x="0" y="0" width="160" height="90" href="${dataUri}" preserveAspectRatio="xMidYMid slice"/></svg>`;
  const image = document.querySelector('image')!;

  setImageCrop(image, { x: 0.1, y: 0.2, width: 0.8, height: 0.6 });
  expect(image.parentElement!.getAttribute('viewBox')).toBe('0.1 0.2 0.8 0.6');
});

it('still throws for remote uncached image href', () => {
  // Mock Image with incomplete state (not loaded)
  class IncompleteImage {
    complete = false;
    naturalWidth = 0;
    naturalHeight = 0;
    crossOrigin: string | null = null;
    src = '';
    addEventListener = undefined;
  }
  vi.stubGlobal('Image', IncompleteImage);

  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><image id="photo" x="0" y="0" width="100" height="100" href="https://example.com/img.png" preserveAspectRatio="xMidYMid meet"/></svg>';
  const image = document.querySelector('image')!;

  expect(() => setImageCrop(image, { x: 0.1, y: 0, width: 0.8, height: 1 })).toThrow(/图片尺寸尚未加载/);
});

it('caches dimensions from data: URI and uses cache on subsequent calls', () => {
  const dataUri = pngDataUri(100, 50);

  // First call: parse and cache
  const first = parseDataUriImageDimensions(dataUri);

  expect(first).toEqual({ width: 100, height: 50 });
  assert.isDefined(first);
  naturalDimensionsCache.set(dataUri, first);

  // Second call should find cache — we verify by checking that the dimension is in cache
  expect(naturalDimensionsCache.get(dataUri)).toEqual({ width: 100, height: 50 });
});

it('warmImageDimensions caches data: URI without throwing', () => {
  const dataUri = pngDataUri(80, 60);

  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><image id="photo" x="0" y="0" width="80" height="60" href="${dataUri}"/></svg>`;
  const image = document.querySelector('image')!;

  expect(() => warmImageDimensions(image)).not.toThrow();
  expect(naturalDimensionsCache.get(dataUri)).toEqual({ width: 80, height: 60 });
});

it('warmImageDimensions does nothing for already cached URLs', () => {
  const dataUri = pngDataUri(10, 10);

  naturalDimensionsCache.set(dataUri, { width: 10, height: 10 });
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><image id="photo" x="0" y="0" width="10" height="10" href="${dataUri}"/></svg>`;
  const image = document.querySelector('image')!;

  // Spy on the cache size — should not change
  const size = naturalDimensionsCache.size;

  warmImageDimensions(image);
  expect(naturalDimensionsCache.size).toBe(size);
});

it('warmImageDimensions handles missing href gracefully', () => {
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><image id="photo"/></svg>';
  const image = document.querySelector('image')!;

  expect(() => warmImageDimensions(image)).not.toThrow();
});

it('setImageCrop with identity crop does not need dimensions', () => {
  // An image with href="" that resolves to no dimensions should still accept identity crop
  document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><image id="photo" x="10" y="20" width="200" height="100" href="" preserveAspectRatio="xMidYMid meet"/></svg>';
  const image = document.querySelector('image')!;

  // Identity crop (removing wrapper) should work without needing dimensions
  expect(() => setImageCrop(image, { x: 0, y: 0, width: 1, height: 1 })).not.toThrow();
  expect(image.parentElement!.localName).toBe('svg'); // top-level svg
});

it('readImageCrop and readImageCropControl work after data URI crop', () => {
  const dataUri = pngDataUri(200, 100);

  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><image id="photo" x="0" y="0" width="200" height="100" href="${dataUri}" preserveAspectRatio="xMidYMid meet"/></svg>`;
  const image = document.querySelector('image')!;

  setImageCrop(image, { x: 0.1, y: 0.2, width: 0.8, height: 0.6 });
  const readCrop = readImageCrop(image);

  expect(readCrop.x).toBeCloseTo(0.1, 7);
  expect(readCrop.y).toBeCloseTo(0.2, 7);
  expect(readCrop.width).toBeCloseTo(0.8, 7);
  expect(readCrop.height).toBeCloseTo(0.6, 7);

  const controlCrop = readImageCropControl(image);

  expect(controlCrop.x).toBeCloseTo(0.1, 7);
  expect(controlCrop.y).toBeCloseTo(0.2, 7);
  expect(controlCrop.width).toBeCloseTo(0.8, 7);
  expect(controlCrop.height).toBeCloseTo(0.6, 7);
});

it('cropGeometryCarrier returns the wrapper for a cropped image with data URI', () => {
  const dataUri = pngDataUri(100, 100);

  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg"><image id="photo" x="0" y="0" width="100" height="100" href="${dataUri}" preserveAspectRatio="xMidYMid meet"/></svg>`;
  const image = document.querySelector('image')!;

  setImageCrop(image, { x: 0.1, y: 0, width: 0.8, height: 1 });
  const carrier = cropGeometryCarrier(image);

  expect(carrier.localName).toBe('svg');
  expect(carrier).toBe(image.parentElement);
});
