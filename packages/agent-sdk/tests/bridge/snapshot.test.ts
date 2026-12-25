import { describe, expect, it } from 'vitest';
import { buildCanvasSnapshotForRuntime as buildSnapshot, inspectCanvasSchemas as inspectSchemas } from '../../src/bridge/snapshot';

const resolveReference = (value: string): string | undefined => /^artis-resource:[a-f0-9]{64}(?:\.[a-z0-9]+)?$/.test(value) ? `https://resources.example/${value.slice('artis-resource:'.length)}` : undefined;
const buildCanvasSnapshotForRuntime = (input: Parameters<typeof buildSnapshot>[0]) => buildSnapshot({ ...input, options: { resolveProjectAssetURL: resolveReference, ...input.options } });
const inspectCanvasSchemas = (schemas: Parameters<typeof inspectSchemas>[0], options: Parameters<typeof inspectSchemas>[1] = {}) => inspectSchemas(schemas, { resolveProjectAssetURL: resolveReference, ...options });

const capabilities = { commands: [], readOnly: false, maxCommands: 4 };
const frameAnimation = { row: 2, col: 3, total: 5, duration: 0.5, animate: true, loop: false };
const schemas = [
  { id: 'frame', type: 'frame', property: { position: [0, 0], width: 800, height: 600, children: ['group'], layoutMode: 'auto', autoLayoutConfig: { gap: 12 } } },
  { id: 'group', type: 'group', parentId: 'frame', property: { position: [20, 30], children: ['title', 'sprite'] } },
  { id: 'title', type: 'text', parentId: 'group', name: 'Title', property: { text: 'Hello', fontSize: 24, fontFamily: 'Arial', color: [1, 1, 1, 1], position: [10, 20], metadata: { accessToken: 'private', note: 'public' } } },
  { id: 'sprite', type: 'sprite', parentId: 'group', property: { image: 'https://cdn.example.test/image.png', position: [30, 40], frameAnimation, colorAdjustment: { brightness: 1, accessToken: 'private-adjustment' } } },
  { id: 'video', type: 'video', isLocked: true, visible: false, property: { video: 'http://127.0.0.1:4000/private.mp4', muted: true, playbackRate: 1.5 } },
  { id: 'generator', type: 'generator', property: { generatorType: 'image', width: 200, height: 200, resourceUrl: 'https://cdn.example.test/generated.png' }, extension: { apiKey: 'private-extension', creative: { extInfo: { customOutput: { prompt: 'A title', model: 'model-a' } } } } },
  { id: 'effect', type: 'effects', property: { effects: 'artis-resource:5a8cd814b7c90026301f2657892f533f541e3ea313a560147d05f8f8775d30d3.json', position: [0, 0], autoFit: true } },
  { id: 'card', type: 'card', property: { cardType: 'html', html: { content: '<p>private markup</p>' }, width: 200, height: 100 } },
  { id: 'shape', type: 'shape', property: { width: 120, height: 80, shape: { type: 'star', pointCount: 5, innerRadiusRatio: 0.5 }, fill: [82, 136, 255, 1], stroke: null, strokeWidth: 0 } },
  { id: 'pen', type: 'pen', property: {
    width: 100, height: 100, fill: null, stroke: [36, 46, 66, 1], strokeWidth: 2,
    path: {
      points: [{ x: 0, y: 0 }, { x: 100, y: 100 }],
      easingIns: [{ x: 0, y: 0 }, { x: -20, y: 0 }],
      easingOuts: [{ x: 20, y: 0 }, { x: 0, y: 0 }],
      shapes: [{ close: false, indexes: [{ point: 0, easingIn: 0, easingOut: 0 }, { point: 1, easingIn: 1, easingOut: 1 }] }],
    },
  } },
];

describe('Canvas snapshot projection', () => {
  it('projects rich-text markup and global style properties for Agent context', () => {
    const richText = buildCanvasSnapshotForRuntime({
      schemas: [{
        id: 'rich-title', type: 'richtext', name: 'Rich title',
        property: {
          text: '<b>Hello</b> <i>Artis</i>', fontFamily: 'sans-serif', fontSize: 40,
          color: [0, 0, 0, 1], textAlign: 'center', textVerticalAlign: 'middle', textOverflow: 'clip',
          lineHeight: 48, letterSpacing: 1, wrapEnabled: true, autoResize: 'autoHeight',
          underline: true, underlineStyle: { color: [1, 0, 0, 1], style: 'wavy' }, fontUrl: 'https://cdn.example.test/font.woff2',
          secret: 'should-not-be-visible',
        },
      }],
      canvasRevision: 3,
      capabilities,
      options: { allowedResourceDomains: ['cdn.example.test'] },
    }).document.elements[0];

    expect(richText).toMatchObject({
      id: 'rich-title', type: 'richtext',
      properties: { text: '<b>Hello</b> <i>Artis</i>', fontFamily: 'sans-serif', fontSize: 40, textAlign: 'center', underline: true, underlineStyle: { style: 'wavy' } },
    });
    expect(richText.omitted).toContain('properties:unlisted');
    expect(richText.assets).toEqual({ resourceUrls: ['https://cdn.example.test/font.woff2'] });
    expect(JSON.stringify(richText)).not.toContain('should-not-be-visible');
  });

  it('projects all built-in ItemSchema types, nested hierarchy, resource policy, and omitted fields', () => {
    const snapshot = buildCanvasSnapshotForRuntime({ schemas, canvasRevision: 7, capabilities, options: { allowedResourceDomains: ['cdn.example.test'] } });
    const elements = snapshot.document.elements;

    expect(elements.map(element => element.type)).toEqual(['frame', 'group', 'text', 'sprite', 'video', 'generator', 'effects', 'card', 'shape', 'pen']);
    expect(snapshot.document).toMatchObject({ truncated: false, totalElementCount: 10 });
    expect(elements.map(element => element.zIndex)).toEqual([0, 0, 0, 1, 1, 2, 3, 4, 5, 6]);
    expect(elements[0]).toMatchObject({ childrenIds: ['group'], runtime: { source: 'store', persistent: true } });
    expect(elements[0].properties).toMatchObject({ width: 800, layoutMode: 'auto', autoLayoutConfig: { gap: 12 } });
    expect(elements[1]).toMatchObject({ parentId: 'frame', childrenIds: ['title', 'sprite'] });
    expect(elements[2]).toMatchObject({ parentId: 'group', properties: { text: 'Hello', position: [10, 20] } });
    expect(elements[2].properties).toMatchObject({ fontSize: 24, fontFamily: 'Arial', color: [1, 1, 1, 1] });
    expect(elements[2].omitted).toContain('properties:unlisted');
    expect(elements[3].assets?.resourceUrls).toEqual(['https://cdn.example.test/image.png']);
    expect(elements[3].properties).toMatchObject({ colorAdjustment: { brightness: 1 }, frameAnimation });
    expect(elements[3].omitted).toContain('properties:sensitive');
    expect(elements[4]).toMatchObject({ visible: false, locked: true, runtime: { editable: false } });
    expect(elements[4].properties).toMatchObject({ muted: true, playbackRate: 1.5 });
    expect(elements[4].assets).toBeUndefined();
    expect(elements[4].omitted).toContain('assets:filtered');
    expect(elements[5]).toMatchObject({ creative: { prompt: 'A title', model: 'model-a' }, assets: { resourceUrls: ['https://cdn.example.test/generated.png'] } });
    expect(elements[5].properties).toMatchObject({ generatorType: 'image' });
    expect(elements[6]).toMatchObject({ assets: { projectPaths: ['artis-resource:5a8cd814b7c90026301f2657892f533f541e3ea313a560147d05f8f8775d30d3.json'] }, runtime: { editable: false } });
    expect(elements[6].properties).toMatchObject({ autoFit: true });
    expect(elements[7].properties).not.toHaveProperty('html');
    expect(elements[7].properties).toMatchObject({ cardType: 'html', width: 200 });
    expect(elements[7].omitted).toContain('properties:html');
    for (const index of [8, 9]) {
      expect(elements[index]).toMatchObject({ runtime: { editable: true } });
      expect(elements[index].properties).toEqual(schemas[index].property);
      expect(elements[index].omitted).not.toContain('properties:unlisted');
    }
    expect(JSON.stringify(snapshot)).not.toContain('private markup');
    expect(JSON.stringify(snapshot)).not.toContain('accessToken');
    expect(JSON.stringify(snapshot)).not.toContain('private-extension');
  });

  it('keeps full sibling z-index when inspecting a filtered or paged truncated document', () => {
    const snapshot = buildCanvasSnapshotForRuntime({ schemas, canvasRevision: 7, capabilities, options: { maxElements: 2 } });

    expect(snapshot.document).toMatchObject({ truncated: true, totalElementCount: 10 });
    expect(snapshot.document.elements.map(element => element.id)).toEqual(['frame', 'group']);

    const byId = inspectCanvasSchemas(schemas, { elementIds: ['sprite'] });

    expect(byId).toMatchObject({ truncated: false, totalElementCount: 1, elements: [{ id: 'sprite', parentId: 'group', zIndex: 1 }] });
    const page = inspectCanvasSchemas(schemas, { types: ['video', 'generator', 'effects'], offset: 1, limit: 1 });

    expect(page).toMatchObject({ truncated: true, totalElementCount: 3, elements: [{ id: 'generator', zIndex: 2 }] });
    expect(inspectCanvasSchemas(schemas, { elementIds: ['missing'] })).toMatchObject({ truncated: false, totalElementCount: 0, elements: [] });
    const geometry = inspectCanvasSchemas(schemas, { types: ['shape', 'pen'] });

    expect(geometry).toMatchObject({ truncated: false, totalElementCount: 2 });
    expect(geometry.elements.map(element => element.properties)).toEqual(schemas.slice(8).map(schema => schema.property));
  });

  it('omits signed or credential-bearing external resource URLs from Agent context', () => {
    const snapshot = buildCanvasSnapshotForRuntime({
      schemas: [
        { id: 'signed', type: 'sprite', property: { image: 'https://cdn.example.test/image.png?signature=private-token' } },
        { id: 'credentials', type: 'sprite', property: { image: 'https://user:password@cdn.example.test/image.png' } },
        { id: 'public', type: 'sprite', property: { image: 'https://cdn.example.test/public.png' } },
      ],
      canvasRevision: 1, capabilities, options: { allowedResourceDomains: ['cdn.example.test'] },
    });

    expect(snapshot.document.elements[0].assets).toBeUndefined();
    expect(snapshot.document.elements[1].assets).toBeUndefined();
    expect(snapshot.document.elements[0].omitted).toContain('assets:filtered');
    expect(snapshot.document.elements[2].assets?.resourceUrls).toEqual(['https://cdn.example.test/public.png']);
    expect(JSON.stringify(snapshot)).not.toContain('private-token');
    expect(JSON.stringify(snapshot)).not.toContain('user:password');
  });

  it('keeps host resource identities and does not recover them from deployment URLs', () => {
    const assetPath = 'artis-resource:fde71dd43064069416c2da4143d0dabd1203ba28cc6f8e816916c51149156993.png';
    const trustedUrl = `http://127.0.0.1:4000/v1/projects/project-1/${assetPath}`;
    const foreignUrl = `https://foreign.example.test/v1/projects/project-1/${assetPath}`;
    const otherProjectUrl = `http://127.0.0.1:4000/v1/projects/project-2/${assetPath}`;
    const snapshot = buildCanvasSnapshotForRuntime({
      schemas: [
        { id: 'trusted', type: 'sprite', property: { image: assetPath }, extension: { references: [trustedUrl, assetPath, foreignUrl] } },
        { id: 'foreign', type: 'sprite', property: { image: foreignUrl } },
        { id: 'other-project', type: 'sprite', property: { image: otherProjectUrl } },
        { id: 'text-path', type: 'text', property: { text: assetPath, image: assetPath } },
      ],
      canvasRevision: 1, capabilities,
      options: { resolveProjectAssetURL: resolveReference },
    });

    expect(snapshot.document.elements[0].assets?.projectPaths).toEqual([assetPath]);
    expect(snapshot.document.elements[0].creative?.references).toEqual([assetPath]);
    expect(snapshot.document.elements[1].assets).toBeUndefined();
    expect(snapshot.document.elements[2].assets).toBeUndefined();
    expect(snapshot.document.elements[3].assets).toBeUndefined();
    expect(snapshot.document.elements[3].omitted).toContain('properties:unlisted');
    expect(JSON.stringify(snapshot)).not.toContain('foreign.example.test');
    expect(JSON.stringify(snapshot)).not.toContain('project-2');
  });

  it('reports filtered and budget-limited resources even when another resource remains visible', () => {
    const limited = buildCanvasSnapshotForRuntime({
      schemas: [
        { id: 'first-url', type: 'sprite', property: { image: 'https://cdn.example.test/first.png' } },
        { id: 'second-url', type: 'sprite', property: { image: 'https://cdn.example.test/second.png' } },
        { id: 'first-path', type: 'video', property: { video: 'artis-resource:f16142edfd0df74bae0d2e25145a8cb19a86f474fa770bfefa2199416e8e2344.mp4' } },
        { id: 'second-path', type: 'video', property: { video: 'artis-resource:3b9bf41f7286cf13903de94510abb0f894eec9c038837c43b28932aa0449be8f.mp4' } },
        { id: 'filtered', type: 'effects', property: { effects: 'https://private.example.test/effect.json' } },
      ],
      canvasRevision: 1, capabilities,
      options: { allowedResourceDomains: ['cdn.example.test'], maxResourceUrls: 1, maxAssetPaths: 1 },
    });

    expect(limited.document.elements[0].assets?.resourceUrls).toEqual(['https://cdn.example.test/first.png']);
    expect(limited.document.elements[1].assets).toBeUndefined();
    expect(limited.document.elements[1].omitted).toContain('assets:resource-url-limit');
    expect(limited.document.elements[2].assets?.projectPaths).toEqual(['artis-resource:f16142edfd0df74bae0d2e25145a8cb19a86f474fa770bfefa2199416e8e2344.mp4']);
    expect(limited.document.elements[3].assets).toBeUndefined();
    expect(limited.document.elements[3].omitted).toContain('assets:project-path-limit');
    expect(limited.document.elements[4].assets).toBeUndefined();
    expect(limited.document.elements[4].omitted).toContain('assets:filtered');
  });

  it('projects both supported project video formats', () => {
    const videos = buildCanvasSnapshotForRuntime({
      schemas: [
        { id: 'mov', type: 'video', property: { video: 'artis-resource:1f1060f8b748930ea0ae602912aee6e1c9263918eddb75c56fc2b0eceaf86f35.mov' } },
        { id: 'webm', type: 'video', property: { video: 'artis-resource:df9ac161cc1e5de21b428acc397c913e241575dfd154e0e5a9f5f1b29eb57694.webm' } },
      ],
      canvasRevision: 1, capabilities,
    }).document.elements;

    expect(videos.map(video => video.assets?.projectPaths)).toEqual([['artis-resource:1f1060f8b748930ea0ae602912aee6e1c9263918eddb75c56fc2b0eceaf86f35.mov'], ['artis-resource:df9ac161cc1e5de21b428acc397c913e241575dfd154e0e5a9f5f1b29eb57694.webm']]);
  });

  it('marks creative metadata and element names that were filtered or shortened', () => {
    const element = buildCanvasSnapshotForRuntime({
      schemas: [{
        id: 'creative', type: 'generator', name: 'A very long name', property: {},
        extension: { ratio: 'very-long-ratio', references: [
          ...Array.from({ length: 9 }, (_, index) => `artis-resource:${String(index).padStart(64, '0')}.png`),
          'https://private.example.test/ref.png',
        ], creative: { extInfo: { customOutput: { prompt: 'Long prompt', model: 'Long model' } } } },
      }],
      canvasRevision: 1, capabilities, options: { maxTextLength: 4 },
    }).document.elements[0];

    expect(element.name).toBe('A ve');
    expect(element.creative?.prompt).toBe('Long');
    expect(element.creative?.references).toHaveLength(8);
    expect(element.omitted).toEqual(expect.arrayContaining(['name:text-limit', 'creative:prompt-limit', 'creative:references-filtered', 'creative:reference-limit']));
  });

  it('reports UTF-8 byte and text truncation instead of silently shortening properties', () => {
    const byteLimited = buildCanvasSnapshotForRuntime({
      schemas: [
        { id: 'text', type: 'text', property: { text: '中文中文中文' } },
        { id: 'sprite', type: 'sprite', property: { frameAnimation } },
      ],
      canvasRevision: 1, capabilities, options: { maxSummaryPropertyBytes: 20 },
    }).document.elements;

    for (const element of byteLimited) {
      expect(element.properties).toEqual({});
      expect(element.omitted).toContain('properties:size-limit');
    }

    const textLimited = buildCanvasSnapshotForRuntime({
      schemas: [{ id: 'text', type: 'text', property: { text: 'abcdef' } }],
      canvasRevision: 1, capabilities, options: { maxTextLength: 3 },
    }).document.elements[0];

    expect(textLimited.properties).toEqual({ text: 'abc' });
    expect(textLimited.omitted).toContain('properties:text-limit');
  });
});
