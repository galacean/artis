import type { AnnotationPoint as Point } from '@galacean/artis-app-protocol';
import { canShareRegion, contextRegion, mergeRegions, type Region } from './context';
import { resolveFrames } from './frames';
import { bounds, positions, type Draft, type Scene } from './geometry';
import type { ArtisCanvasBridgeState } from '../canvas/use-artis-canvas-bridge';

// Read the same CSS tokens as the on-canvas controls once per PNG. A theme
// change during an asynchronous capture must not split a multi-panel image.
function previewStyle() {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string) => style.getPropertyValue(name).trim();

  return {
    background: token('--bg'), text: token('--text'), muted: token('--text-muted'),
    pin: token('--primary-action'), number: token('--primary-action-text'),
    stroke: token('--primary-strong'), fill: token('--annotation-fill'), font: token('--font-family'),
  };
}

type Panel = { region: Region; notes: Draft[]; cards: Map<string, string | undefined> };

// Two notes on the same card may refer to different scroll positions or tabs.
// Keep their original numbers but never put them over each other's pixels.
export async function makePreview(canvas: ArtisCanvasBridgeState, scene: Scene, notes: Draft[]) {
  const images = await resolveFrames(scene, notes);
  const panels: Panel[] = [];
  let schematic = false;

  for (const note of notes) {
    const region = contextRegion(scene, note);

    if (!region.items.length) { schematic = true; }
    const cards = note.elementIds.filter(id => scene.targets.get(id)?.card).map(id => {
      const frame = note.frames?.find(entry => entry.id === id);

      return [id, frame && images.get(frame)] as const;
    });
    let panel = panels.find(p => canShareRegion(p.region, region) &&
      cards.every(([id, url]) => !p.cards.has(id) || p.cards.get(id) === url));

    if (!panel) {
      panel = { region, notes: [], cards: new Map() };
      panels.push(panel);
    } else {
      panel.region = mergeRegions(scene, panel.region, region);
    }
    panel.notes.push(note);
    for (const [id, url] of cards) { panel.cards.set(id, url); }
  }

  const style = previewStyle();
  const tiles = [];

  for (const panel of panels) {
    const tile = await renderPanel(canvas, scene, panel, notes, style);

    tiles.push(tile.output);
    if (tile.empty) { schematic = true; }
  }
  const output = tiles.length === 1 ? tiles[0] : arrange(tiles, style.background);
  const png = output.toDataURL('image/png').split(',')[1];

  if (!png) { throw new Error('No preview'); }

  return { png, schematic: schematic || panels.some(p => [...p.cards.values()].includes(undefined)) };
}

function arrange(tiles: HTMLCanvasElement[], background: string) {
  const width = Math.max(...tiles.map(tile => tile.width));
  const height = Math.max(...tiles.map(tile => tile.height));
  const columns = Math.min(tiles.length, Math.max(1, Math.round(Math.sqrt(tiles.length * height / width))));
  const rows = Math.ceil(tiles.length / columns);
  // Leave room under the server's 8 MB bound even for noisy RGBA images.
  const scale = Math.min(1, 1360 / Math.max(columns * width, rows * height));
  const output = document.createElement('canvas');

  output.width = Math.ceil(columns * width * scale);
  output.height = Math.ceil(rows * height * scale);
  const context = output.getContext('2d');

  if (!context) { throw new Error('No 2D context'); }
  context.fillStyle = background;
  context.fillRect(0, 0, output.width, output.height);
  context.scale(scale, scale);
  tiles.forEach((tile, i) => {
    const x = i % columns * width + (width - tile.width) / 2;
    const y = Math.floor(i / columns) * height + (height - tile.height) / 2;

    context.drawImage(tile, x, y);
  });

  return output;
}

// Only the bounded artwork crop is composited. The app shell is never captured.
async function renderPanel(canvas: ArtisCanvasBridgeState, scene: Scene, { notes, cards, region }: Panel, all: Draft[], style: ReturnType<typeof previewStyle>) {
  const { items, area: extent } = region;
  const shapes = notes.map(note => positions(scene, note));
  const scale = 1200 / Math.max(extent.width, extent.height, 100);
  const output = document.createElement('canvas');
  const pad = 40;

  output.width = Math.max(180, Math.ceil(extent.width * scale) + 2 * pad);
  output.height = Math.max(150, Math.ceil(extent.height * scale) + 2 * pad);
  const x = (n: number) => pad + (n - extent.x) * scale;
  const y = (n: number) => pad + (n - extent.y) * scale;
  const context = output.getContext('2d');

  if (!context) { throw new Error('No 2D context'); }
  const path = (corners: Point[]) => {
    context.beginPath();
    corners.forEach(([u, v]) => context.lineTo(x(u), y(v)));
    context.closePath();
  };
  const drawable = items.filter(item => !item.card);
  let rendered = false;

  if (drawable.length) {
    try {
      const url = await canvas.renderCanvas(drawable.map(item => item.id));

      if (url) {
        const image = new Image();

        image.src = url;
        await image.decode();
        const area = bounds(drawable.flatMap(item => item.box));
        const side = Math.max(area.width, area.height);
        const sx = (side - area.width) / 2;
        const sy = (side - area.height) / 2;

        context.save();
        context.beginPath();
        context.rect(pad, pad, extent.width * scale, extent.height * scale);
        context.clip();
        context.drawImage(image, x(area.x - sx), y(area.y - sy), side * scale, side * scale);
        context.restore();
        rendered = true;
      }
    } catch { /* Keep the geometry and allow an explicit text-only fallback. */ }
  }
  if (drawable.length && !rendered) { throw new Error('Screenshot unavailable'); }
  for (const item of items) {
    if (!item.card) { continue; }
    const url = cards.get(item.id);

    if (url) {
      const image = new Image();

      image.src = url;
      await image.decode();
      // Apply the same local-to-view transform as geometry.project, including
      // rotation, reflections and non-uniform scaling.
      const [a, b, , d] = item.box;

      context.save();
      context.transform((b[0] - a[0]) * scale, (b[1] - a[1]) * scale,
        (d[0] - a[0]) * scale, (d[1] - a[1]) * scale, x(a[0]), y(a[1]));
      context.drawImage(image, 0, 0, 1, 1);
      context.restore();
      continue;
    }
    path(item.box);
    context.strokeStyle = style.muted;
    context.lineWidth = 2;
    context.stroke();
    const area = bounds(item.box);

    context.fillStyle = style.text;
    context.font = `20px ${style.font}`;
    context.textAlign = 'center';
    context.fillText(item.label.slice(0, 55), x(area.x + area.width / 2), y(area.y + area.height / 2), area.width * scale);
  }
  // A nearby text box may intersect a blank mark without any visible glyphs.
  const empty = notes.every(note => !note.elementIds.length) &&
    !new Uint32Array(context.getImageData(0, 0, output.width, output.height).data.buffer).some(pixel => pixel !== 0);

  context.globalCompositeOperation = 'destination-over';
  context.fillStyle = style.background;
  context.fillRect(0, 0, output.width, output.height);
  context.globalCompositeOperation = 'source-over';
  context.font = `600 18px ${style.font}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  shapes.forEach((shape, index) => {
    const [a, b] = shape[0];

    if (shape.length > 1) {
      path(shape);
      context.fillStyle = style.fill;
      context.fill();
      context.strokeStyle = style.stroke;
      context.lineWidth = 3;
      context.stroke();
    }
    context.beginPath();
    context.arc(x(a), y(b), 18, 0, Math.PI * 2);
    context.fillStyle = style.pin;
    context.fill();
    context.lineWidth = 3;
    context.strokeStyle = style.background;
    context.stroke();
    context.fillStyle = style.number;
    context.fillText(String(all.indexOf(notes[index]) + 1), x(a), y(b));
  });

  return { output, empty };
}
