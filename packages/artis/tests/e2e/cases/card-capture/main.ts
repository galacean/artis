import { Artis, ArtisItemType } from '../../../../src';

const host = document.getElementById('host')!;
const artis = new Artis(host);
const colors = ['#186252', '#cc5500'];

function check (condition: unknown, detail: string): asserts condition {
  if (!condition) { throw new Error(detail); }
}

async function checkImage (url: string | undefined, width: number, expected?: string) {
  check(url, 'Missing capture');
  const image = new Image();

  image.src = url;
  await image.decode();
  check(image.width === width, `Expected width ${width}, received ${image.width}`);
  const ctx = document.createElement('canvas').getContext('2d')!;

  ctx.drawImage(image, 0, 0, 100, 80);
  const actual = '#' + Array.from(ctx.getImageData(50, 40, 1, 1).data.slice(0, 3))
    .map(n => n.toString(16).padStart(2, '0')).join('');

  if (expected) { check(actual === expected, `Expected ${expected}, received ${actual}`); }
}

async function run () {
  const modes = ['isolated', 'designer', 'blocked'];
  const html = `<!doctype html><style>body{margin:0}section{height:100vh}</style>
    <section style="background:${colors[0]}"></section><section style="background:${colors[1]}"></section>
    <script>addEventListener('message', e => {if (e.data === 'scroll') scrollTo(0, innerHeight)})</script>`;

  artis.operations.registerCardTypes(modes.map(type => ({
    type, label: type, iconUrl: '',
    html: () => ({ content: { kind: 'inline' as const, html: type === 'blocked' ? '<div>no scripts</div>' :
        type === 'designer' ? '<body style="margin:0;background:#186252"><div style="height:100vh"></div></body>' : html,
      sandbox: type === 'blocked' ? '' : type === 'designer' ? 'allow-scripts allow-same-origin' : 'allow-scripts' } }),
  })));
  await artis.run({ items: modes.map((id, i) => ({
    id, type: ArtisItemType.CARD, property: { cardType: id, width: 160, height: 120, position: [100 + 180 * i, 100], autoHeight: false },
  })) });
  const service = artis.screenshot;
  const viewport = { cardCaptureMode: 'viewport' as const, cardPixelRatio: 3 };

  await new Promise(resolve => requestAnimationFrame(resolve));
  check(host.querySelector('iframe')?.contentDocument === null, 'The isolated frame must stay opaque');
  await checkImage(await service.captureCard('isolated', viewport), 480, colors[0]);
  await checkImage(await service.captureCard('isolated', {
    ...viewport, cardCaptureStyle: 'section { background:#123456 !important }',
  }), 480, '#123456');
  await checkImage(await service.generateByItemIds('isolated', { size: [160, 120] }), 160);
  artis.htmlCard.getWindow('isolated')!.postMessage('scroll', '*');
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  await checkImage(await service.generateByItemIds('isolated', { ...viewport, size: [160, 120] }), 160, colors[1]);
  await checkImage(await service.generateByItemIds('designer', { size: [160, 120], fit: 'cover', position: 'top' }), 160, colors[0]);
  check(!await service.generateByItemIds(modes), 'Default export must fail on a blocked card');
  const preview = await service.generateByItemIds(modes, { onCardCaptureFailure: 'placeholder', size: [480, 120] });

  await checkImage(preview, 480);
  // The placeholder must occupy the blocked card's position, with the
  // neighbouring cards still rendered in the same composite.
  const pixels = document.createElement('canvas').getContext('2d')!;
  const composite = new Image();

  composite.src = preview!;
  await composite.decode();
  pixels.drawImage(composite, 0, 0, 300, 80);
  const data = pixels.getImageData(0, 0, 300, 80).data;
  const containsColor = (left: number, right: number, rgb: number) => {
    for (let y = 0; y < 80; y++) {
      for (let x = left; x < right; x++) {
        const i = (y * 300 + x) * 4;

        if (((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) === rgb && data[i + 3] === 255) { return true; }
      }
    }

    return false;
  };

  check(containsColor(100, 200, 0x186252), 'Missing neighbouring card in the preview');
  check(containsColor(200, 300, 0xe5e7eb), 'Missing placeholder in the preview');
  const batch = await service.generateBatchByItemGroups([['blocked'], ['isolated']]);

  check(!batch[0].ok && batch[1].ok, 'Failures should be scoped to their own batch group');
}

void run().then(() => { document.body.dataset.status = 'passed'; }, error => {
  document.body.dataset.status = String(error);
});
