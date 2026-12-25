import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { parseGePreviewSize, prepareEffectsFromFile } from './canvas-upload-prepare';

it('用真实转换器导入 Lottie JSON 和 ZIP，保留合成尺寸和图层', async () => {
  const json = JSON.stringify({
    v: '5.7.0', fr: 30, ip: 0, op: 30, w: 320, h: 180, assets: [],
    layers: [{
      ty: 1, ind: 1, nm: 'panel', sw: 320, sh: 180, sc: '#ff2233', ip: 0, op: 30, st: 0,
      ks: {
        o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [160, 90, 0] },
        a: { a: 0, k: [160, 90, 0] }, s: { a: 0, k: [100, 100, 100] },
      },
    }],
  });
  const zip = await new JSZip().file('nested/scene.json', json).generateAsync({ type: 'arraybuffer' });

  for (const file of [new File([json], 'scene.json'), new File([zip], 'scene.zip')]) {
    const { geFile, geScene } = await prepareEffectsFromFile(file);

    expect(geFile.name).toBe('scene.json');
    expect(geScene).toMatchObject({ type: 'ge', items: [expect.any(Object)] });
    expect(parseGePreviewSize(geScene)).toEqual({ width: 320, height: 180 });
  }
});
