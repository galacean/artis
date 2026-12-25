import { SaxesParser } from 'saxes';
import type { SlidePage } from './adapter.js';

const blocked = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video']);
const visible = new Set(['rect', 'ellipse', 'circle', 'path', 'line', 'polyline', 'polygon', 'image', 'use', 'text']);
const raster = /^data:image\/(?:png|jpeg|webp|gif);base64,[a-zA-Z0-9+/=\s]+$/;
const local = /^#[^\s]+$/;

function checkStyle(value: string) {
  const external = [...value.matchAll(/url\(([^)]*)\)/gi)].some(match =>
    !local.test(match[1].trim().replace(/^(['"])(.+)\1$/, '$2')));

  if (/@import\b/i.test(value) || external) {
    throw new Error('Embed dependencies. Only internal CSS URL references are supported.');
  }
}

function inspect(svg: string) {
  const parser = new SaxesParser({ xmlns: true });
  let root = false;
  let ratio = 0;
  let shapes = 0;
  let style = '';
  let inStyle = false;
  let hiddenDepth = 0;
  const ids = new Set<string>();
  const references = new Set<string>();

  parser.on('doctype', () => { throw new Error('DOCTYPE is not supported.'); });
  parser.on('processinginstruction', () => { throw new Error('External processing instructions are not supported.'); });
  parser.on('opentag', tag => {
    const name = tag.local.toLowerCase();

    if (!root) {
      if (tag.local !== 'svg' || tag.uri !== 'http://www.w3.org/2000/svg') { throw new Error('Expected an SVG root with xmlns.'); }
      const box = tag.attributes.viewBox?.value.trim().split(/[\s,]+/).map(Number);
      const w = Number(tag.attributes.width?.value.replace(/px$/, ''));
      const h = Number(tag.attributes.height?.value.replace(/px$/, ''));
      const dimensions = box ?? [0, 0, w, h];

      if (dimensions.length !== 4 || !dimensions.every(Number.isFinite) || dimensions[2] <= 0 || dimensions[3] <= 0) {
        throw new Error('Provide a positive viewBox or explicit pixel width and height.');
      }
      ratio = dimensions[2] / dimensions[3];
      root = true;
    }
    if (name === 'style') { inStyle = true; }
    if (blocked.has(name)) { throw new Error('Unsupported active content: ' + name); }
    if (['defs', 'symbol', 'clippath', 'mask', 'pattern', 'marker'].includes(name)) { hiddenDepth++; }
    if (visible.has(name) && !hiddenDepth) { shapes++; }
    for (const attr of Object.values(tag.attributes)) {
      const key = attr.local.toLowerCase();
      const value = attr.value.trim();

      if (key.startsWith('on') || key === 'base') { throw new Error('Unexpected SVG attribute: ' + key); }
      if (key === 'id') {
        if (ids.has(value)) { throw new Error('Duplicate SVG ID: ' + value); }
        ids.add(value);
      }
      if (key === 'href' || key === 'src') {
        if (local.test(value)) { references.add(value.slice(1)); } else if (name !== 'image' || !raster.test(value)) { throw new Error('Embed images as data URIs and use local fragment references.'); }
      }
      if (key === 'style' || /url\(/i.test(value)) {
        checkStyle(value);
        for (const match of value.matchAll(/url\(\s*['"]?#([^\s'")]+)/gi)) { references.add(match[1]); }
      }
    }
  });
  parser.on('closetag', tag => {
    if (tag.local === 'style') { inStyle = false; }
    if (['defs', 'symbol', 'clippath', 'mask', 'pattern', 'marker'].includes(tag.local.toLowerCase())) { hiddenDepth--; }
  });
  parser.on('text', value => { if (inStyle) { style += value; } });
  parser.on('cdata', value => { if (inStyle) { style += value; } });
  parser.write(svg).close();
  checkStyle(style);
  if (!root || !shapes) { throw new Error('Empty SVG page.'); }
  for (const id of references) { if (!ids.has(id)) { throw new Error('Missing SVG reference: #' + id); } }

  return ratio;
}

export function validatePages(pages: SlidePage[]) {
  let ratio = 0;
  let bytes = 0;

  for (const [index, page] of pages.entries()) {
    try {
      const size = Buffer.byteLength(page.svg);

      bytes += size;
      if (size > 2 * 1024 * 1024 || bytes > 8 * 1024 * 1024) { throw new Error('Maximum 2 MiB per page and 8 MiB per deck.'); }
      const current = inspect(page.svg);

      if (ratio && Math.abs(current / ratio - 1) > 0.001) { throw new Error('Page aspect ratio differs from page 1.'); }
      ratio = current;
    } catch (error) {
      throw new Error(`Page ${index + 1} (${page.name}): ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  }

  return ratio;
}
