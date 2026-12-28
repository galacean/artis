import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

// Use the browser's displayed pixels as ground truth. Reading schema boxes here
// would reproduce the same error as the old export when a group was moved.
async function artwork(page, png) {
  return page.evaluate(async encoded => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + encoded;
    await image.decode();
    const surface = document.createElement('canvas');
    surface.width = image.width;
    surface.height = image.height;
    const ctx = surface.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
    const boxes = {};
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
      const id = r > 210 && g < 160 && b < 90 ? 'orange'
        : b > 190 && r < 90 && g < 160 ? 'blue'
        : r > 165 && g < 100 && b > 110 ? 'pink' : undefined;
      if (!id) continue;
      const x = (i / 4) % image.width, y = Math.floor(i / 4 / image.width);
      const box = boxes[id] ??= { left: x, top: y, right: x, bottom: y };
      box.left = Math.min(x, box.left);
      box.top = Math.min(y, box.top);
      box.right = Math.max(x, box.right);
      box.bottom = Math.max(y, box.bottom);
    }
    return boxes;
  }, png);
}

export async function checkAlignment(page, api, folder, theme) {
  const { project } = await api('/v1/projects', { protocolVersion: 1, titleSource: 'user', title: 'Annotation alignment' });
  const rect = (id, position, fill, rotation = 0, parentId) => ({
    id, type: 'shape', name: id, parentId,
    property: { position, width: 140, height: 72, rotation: [0, 0, rotation], shape: { type: 'rect' }, fill: [...fill, 1], stroke: null },
  });
  // The group is intentionally offset from the center of the stored children.
  const items = [
    rect('backdrop', [240, 114], [70, 136, 93]),
    rect('orange', [186, 114], [241, 116, 32], 28),
    rect('blue', [256, 310], [38, 103, 224], 0, 'pair'),
    rect('pink', [492, 310], [206, 53, 136], 0, 'pair'),
    { type: 'group', id: 'pair', property: { position: [314, 290], children: ['blue', 'pink'] } },
  ];
  await api(`/v1/projects/${project.id}/canvas`, {
    protocolVersion: 1, mutationId: project.id, expectedVersion: 0, expectedHash: null, items,
  }, 'PUT');
  const url = new URL(page.url());
  url.searchParams.set('project', project.id);
  await page.evaluate(value => {
    const key = 'artis.preferences.v1';
    const preferences = JSON.parse(localStorage.getItem(key) ?? '{}');
    localStorage.setItem(key, JSON.stringify({ ...preferences, version: 1, theme: value }));
  }, theme);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.locator('.canvas-left-toolbar [aria-pressed]').first().click();
  const layer = page.locator('.annotation-layer');
  await layer.waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
  const capture = async () => (await layer.screenshot()).toString('base64');
  const note = async (start, end, text) => {
    const bounds = await layer.boundingBox();
    await page.mouse.move(start[0] + bounds.x, start[1] + bounds.y);
    await page.mouse.down();
    if (end) await page.mouse.move(end[0] + bounds.x, end[1] + bounds.y, { steps: 8 });
    await page.mouse.up();
    const field = page.locator('.annotation-editor textarea');
    await field.fill(text);
    await field.press('Enter');
    await field.waitFor({ state: 'hidden' });
  };
  await page.mouse.move(0, 0);
  const before = await artwork(page, await capture());
  const { orange, blue, pink } = before;
  assert(orange && blue && pink, JSON.stringify(before));
  // Off-center so a lost rotation changes which pixels are under the pin.
  await note([orange.left + (orange.right - orange.left) * 0.3, orange.top + (orange.bottom - orange.top) * 0.63], null, '旋转图形的左侧');
  await note([blue.left - 17, blue.top - 17], [pink.right + 17, pink.bottom + 17], '框选组合中的两个图形');
  // Mark the underlying poster last. The pin order must not change the layer order.
  await note([orange.right + (orange.right - orange.left) * 0.10, (orange.top + orange.bottom) / 2], null, '底图改浅');
  const pin = layer.locator('.annotation-pin').first();
  const original = await pin.boundingBox();
  await layer.evaluate(node => {
    node.dispatchEvent(new WheelEvent('wheel', { deltaY: 18, ctrlKey: true }));
    node.dispatchEvent(new WheelEvent('wheel', { deltaX: -13, deltaY: 12 }));
  });
  await page.waitForFunction(x => Math.abs(document.querySelector('.annotation-pin').getBoundingClientRect().x - x) > 5, original.x);
  await page.mouse.move(0, 0);
  const screen = await capture();
  await writeFile(path.join(folder, theme + '-screen.png'), Buffer.from(screen, 'base64'));
  const displayed = await artwork(page, screen);
  const marks = await layer.evaluate(node => {
    const origin = node.getBoundingClientRect();
    const pin = node.querySelector('.annotation-pin');
    const bounds = pin.getBoundingClientRect();
    const outline = node.querySelector('.annotation-outline polygon');
    const style = getComputedStyle(outline);
    const corners = Array.from(outline.points, p => [p.x, p.y]);
    return {
      pin: [bounds.left + bounds.width / 2 - origin.left, bounds.top + bounds.height / 2 - origin.top],
      corners, color: getComputedStyle(pin).backgroundColor, stroke: style.stroke, fill: style.fill,
    };
  });
  assert(displayed.orange.right - displayed.orange.left < orange.right - orange.left, 'Zoom did not change');
  const submitted = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/v1/runs'));
  await page.route('**/v1/runs', r => r.fulfill({ status: 409, json: { error: { code: 'UNAVAILABLE', message: 'Fixture' } } }), { times: 1 });
  await page.locator('.chat-pane .send-button:not(:disabled)').click();
  const { annotations, annotationPreview } = (await submitted).postDataJSON();
  assert.deepEqual(annotations.notes[0].elementIds, ['orange']);
  assert.deepEqual(annotations.notes[2].elementIds, ['backdrop']);
  assert.deepEqual(annotations.notes[1].elementIds.sort(), ['blue', 'pair', 'pink']);
  await writeFile(path.join(folder, theme + '-preview.png'), Buffer.from(annotationPreview, 'base64'));
  const preview = await artwork(page, annotationPreview);
  assert(preview.orange && preview.orange.right > preview.blue.left, 'Annotating the background last covered the foreground');
  // One uniform translation and scale must explain all the visible pixels.
  // Anchor on the group, then check the rotated sibling, the pin and the border.
  const scale = (preview.pink.right - preview.blue.left) / (displayed.pink.right - displayed.blue.left);
  const x = value => preview.blue.left + (value - displayed.blue.left) * scale;
  const y = value => preview.blue.top + (value - displayed.blue.top) * scale;
  const errors = [];
  for (const id of ['orange', 'blue', 'pink']) {
    for (const edge of ['left', 'right', 'top', 'bottom']) {
      const project = edge === 'left' || edge === 'right' ? x : y;
      errors.push(Math.abs(project(displayed[id][edge]) - preview[id][edge]));
    }
  }
  // Allow raster rounding, antialiasing and downsampling of the 1536px input.
  const maxOffset = Math.max(...errors);
  assert(maxOffset < 5, `Preview moved the artwork by ${maxOffset} pixels`);
  const [a, , b] = marks.corners;
  const samples = await page.evaluate(async ({ png, pin, rect, marks }) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + png;
    await image.decode();
    const surface = document.createElement('canvas');
    surface.width = image.width;
    surface.height = image.height;
    const ctx = surface.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const rgb = (u, v) => [...ctx.getImageData(Math.round(u), Math.round(v), 1, 1).data].slice(0, 3);
    const [l, t, r, b] = rect;
    const cx = (l + r) / 2, cy = (t + b) / 2;
    const gap = rgb(cx, cy);
    const swatch = document.createElement('canvas').getContext('2d');
    const color = css => {
      swatch.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg');
      swatch.fillRect(0, 0, 1, 1);
      swatch.fillStyle = css;
      swatch.fillRect(0, 0, 1, 1);
      return [...swatch.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const stroke = color(marks.stroke);
    const line = (u, v, dx, dy) => [-3, -2, -1, 0, 1, 2, 3].some(i =>
      rgb(u + i * dx, v + i * dy).every((value, channel) => Math.abs(value - stroke[channel]) < 3));
    return {
      pins: [rgb(pin[0] + 11, pin[1]), rgb(l + 11, t - 5)],
      color: color(marks.color), gap, fill: color(marks.fill), background: rgb(3, 3),
      edges: [line(l, cy, 1, 0), line(r, cy, 1, 0), line(cx, t, 0, 1), line(cx, b, 0, 1)],
    };
  }, { png: annotationPreview, pin: [x(marks.pin[0]), y(marks.pin[1])], rect: [x(a[0]), y(a[1]), x(b[0]), y(b[1])], marks });
  assert.deepEqual(samples.pins, [samples.color, samples.color]);
  assert(samples.edges.every(Boolean), JSON.stringify(samples));
  assert.notDeepEqual(samples.gap, samples.background);
  assert(samples.gap.every((v, i) => Math.abs(v - samples.fill[i]) <= 1), JSON.stringify(samples));
  return { maxOffset, samples };
}
