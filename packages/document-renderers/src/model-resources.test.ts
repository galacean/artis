import { afterEach, expect, it, vi } from 'vitest';
import type { DocumentContext } from '@galacean/artis-app-client/renderer';
import { createBuiltinDocumentRenderers } from './index';
import { loadDocumentModel, modelResourcePath } from './model-resources';

afterEach(() => { vi.restoreAllMocks(); });

function fixture(animated = false, external = false) {
  const binary = Buffer.alloc(88);

  [-1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1].forEach((value, index) => binary.writeFloatLE(value, index * 4));
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'triangle' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: binary.length, uri: external ? './mesh.bin' : `data:application/octet-stream;base64,${binary.toString('base64')}` }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 8 }, { buffer: 0, byteOffset: 44, byteLength: 24 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-1, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1] },
      { bufferView: 2, componentType: 5126, count: 2, type: 'VEC3' },
    ],
    animations: animated ? [{ name: 'Move', samplers: [{ input: 1, output: 2 }], channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }] }] : [],
  };
  const entry = new TextEncoder().encode(JSON.stringify(json));
  const readBytes = vi.fn(async (path: string) => path.endsWith('.bin') ? new Uint8Array(binary) : entry);
  const context: DocumentContext = {
    document: { documentId: 'model', revision: 1, contentHash: 'hash', title: 'Model', mediaType: 'model/gltf+json', entry: 'output/model/scene.gltf', files: [
      { path: 'output/model/scene.gltf', size: entry.byteLength, sha256: 'entry' },
      ...external ? [{ path: 'output/model/mesh.bin', size: binary.byteLength, sha256: 'bin' }] : [],
    ] }, signal: new AbortController().signal, resources: { url: vi.fn(), readText: vi.fn(), readBytes },
  };

  return { context, readBytes };
}

it('registers GLB and glTF as an optional read-only renderer', () => {
  const model = createBuiltinDocumentRenderers().find(plugin => plugin.id === 'builtin.model3d');

  expect(model?.mediaTypes).toEqual(['model/gltf-binary', 'model/gltf+json']);
  expect(model?.capabilities).toEqual({ read: true, edit: false, toolbar: true });
});

it('converts geometry, supplies missing normals and preserves animation paths and names', async () => {
  const model = await loadDocumentModel(fixture().context);
  const vertices = model.resource.meshes[0].geometryData.vertexData;

  expect(vertices.vertexCount).toBe(3);
  expect(vertices.channels.map(channel => channel.semantic)).toContain('NORMAL');
  expect(model.resource.animations).toHaveLength(0);
  const animated = await loadDocumentModel(fixture(true).context);

  expect(animated.names).toEqual(['Move']);
  expect(animated.resource.animations[0].animationClipData.positionCurves).toMatchObject([{ path: 'triangle' }]);
});

it('resolves slash-containing and duplicate nodes without stealing existing animation target names', async () => {
  const { context, readBytes } = fixture(true);
  const source = JSON.parse(new TextDecoder().decode(await readBytes(context.document.entry)));

  source.nodes = [
    { name: 'LUMA / LX-33', children: [1, 2, 3, 4] },
    { name: 'arm', mesh: 0 }, { name: 'arm' }, { name: 'node_0' }, { name: 'LUMA _ LX-33' },
  ];
  source.animations[0].channels = [1, 2, 3, 4].map(node => ({ sampler: 0, target: { node, path: 'translation' } }));
  const bytes = new TextEncoder().encode(JSON.stringify(source));

  readBytes.mockResolvedValue(bytes);
  const { resource } = await loadDocumentModel(context);
  const nodes = resource.scenes[0].vfxItemData;
  const paths = resource.animations[0].animationClipData.positionCurves!.map(curve => curve.path);

  expect(new Set(paths).size).toBe(4);
  expect(paths.map(path => path.split('/').at(-1))).toEqual(expect.arrayContaining(['arm', 'node_0', 'LUMA _ LX-33']));
  for (const path of paths) {
    const parts = path.split('/');

    expect(parts).toHaveLength(2);
    for (const part of parts) { expect(nodes.some(node => node.name === part)).toBe(true); }
  }
  expect(JSON.parse(new TextDecoder().decode(bytes))).toEqual(source);
});

it('keeps animation targets distinct from inherited GE cache keys', async () => {
  const { context, readBytes } = fixture(true);
  const source = JSON.parse(new TextDecoder().decode(await readBytes(context.document.entry)));

  source.nodes[0].name = 'constructor';
  readBytes.mockResolvedValue(new TextEncoder().encode(JSON.stringify(source)));
  const { resource } = await loadDocumentModel(context);
  const path = resource.animations[0].animationClipData.positionCurves![0].path;

  expect(Object.hasOwn(Object.prototype, path)).toBe(false);
  expect(resource.scenes[0].vfxItemData.some(node => node.name === path)).toBe(true);
});

it('reads declared relative dependencies without asking the browser for a network URL', async () => {
  const { context, readBytes } = fixture(false, true);
  const model = await loadDocumentModel(context);

  expect(model.resource.meshes).toHaveLength(1);
  expect(readBytes.mock.calls.map(call => call[0])).toEqual(['output/model/scene.gltf', 'output/model/mesh.bin']);
  expect(context.resources.url).not.toHaveBeenCalled();
});

it('rejects missing, absolute and remote dependencies without fetching them', () => {
  const files = [{ path: 'output/model/mesh.bin' }];

  expect(modelResourcePath('./mesh.bin', 'output/model/scene.gltf', files)).toBe(files[0].path);
  for (const path of ['https://cdn.test/a.bin', '//cdn.test/a.bin', '/secret', '../private.bin', 'blob:secret', 'file:///secret', 'mesh.bin?token=x', '\\secret']) {
    expect(() => modelResourcePath(path, 'output/model/scene.gltf', files)).toThrow();
  }
});

it('rejects a model with a CDN buffer before any network request', async () => {
  const { context, readBytes } = fixture();
  const json = JSON.parse(new TextDecoder().decode(await readBytes(context.document.entry)));

  json.buffers[0].uri = 'https://cdn.test/model.bin';
  readBytes.mockResolvedValue(new TextEncoder().encode(JSON.stringify(json)));
  const fetch = vi.spyOn(globalThis, 'fetch');

  await expect(loadDocumentModel(context)).rejects.toThrow('relative files');
  expect(fetch).not.toHaveBeenCalled();
});

it('rejects oversized, invalid and canceled models', async () => {
  const { context, readBytes } = fixture();

  context.document.files[0].size = 65 * 1024 * 1024;
  await expect(loadDocumentModel(context)).rejects.toThrow('64 MiB');
  expect(readBytes).not.toHaveBeenCalled();
  context.document.files[0].size = 4;
  readBytes.mockResolvedValueOnce(new Uint8Array([0, 1, 2, 3]));
  await expect(loadDocumentModel(context)).rejects.toThrow();
  context.signal = AbortSignal.abort();
  await expect(loadDocumentModel(context)).rejects.toThrow();
});
