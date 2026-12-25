import type { DocumentResources } from '@galacean/artis-app-client/renderer';

async function rasterize(source: string, signal: AbortSignal) {
  const img = new Image();

  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source);
  await img.decode();
  signal.throwIfAborted();
  const root = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
  const box = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  const ratio = box ? box[2] / box[3] : img.naturalWidth / img.naturalHeight;

  if (!Number.isFinite(ratio) || ratio < 0.2 || ratio > 5) { throw new Error('Invalid slide proportions.'); }
  const canvas = document.createElement('canvas');

  canvas.width = Math.round(Math.min(1920, 1920 * ratio));
  canvas.height = Math.round(canvas.width / ratio);
  const ctx = canvas.getContext('2d');

  if (!ctx) { throw new Error('Canvas unavailable.'); }
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  return { ratio, data: canvas.toDataURL('image/png') };
}

/** One flattened slide per page. Keep the original SVG files in the source archive. */
export async function exportPresentation(title: string, paths: string[], resources: DocumentResources, signal: AbortSignal) {
  const { default: Presentation } = await import('pptxgenjs');
  const deck = new Presentation();

  deck.title = title;
  deck.author = 'Artis';
  let width = 0;
  let height = 0;

  for (const path of paths) {
    signal.throwIfAborted();
    const { ratio, data } = await rasterize(await resources.readText(path, signal), signal);

    if (!width) {
      width = Math.min(40 / 3, 40 / 3 * ratio);
      height = width / ratio;
      deck.defineLayout({ name: 'SLIDES', width, height });
      deck.layout = 'SLIDES';
    }
    const w = Math.min(width, height * ratio);
    const h = w / ratio;

    deck.addSlide().addImage({ data, x: (width - w) / 2, y: (height - h) / 2, w, h, altText: title });
  }
  const file = await deck.write({ outputType: 'blob' });

  if (!(file instanceof Blob)) { throw new Error('Unable to export slides.'); }

  return file;
}
