// A textured triangle and two independent motion clips, generated entirely in memory.
export function modelFixture(name) {
  const binary = name.endsWith('.glb');
  const animated = name.includes('animated');
  const model = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }] }],
    materials: [{ doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.15, 0.8, 0.9, 1], metallicFactor: 0 } }],
    bufferViews: [], accessors: [],
  };
  const chunks = [];
  let byteLength = 0;
  function accessor(type, count, values, range) {
    const bytes = Buffer.alloc(values.length * 4);
    values.forEach((value, i) => bytes.writeFloatLE(value, i * 4));
    chunks.push(bytes);
    const bufferView = model.bufferViews.length;
    model.bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length });
    model.accessors.push({ bufferView, componentType: 5126, type, count, ...range });
    byteLength += bytes.length;
    return bufferView;
  }
  accessor('VEC3', 3, [-1, -1, 0, 1, -1, 0, 0, 1, 0], { min: [-1, -1, 0], max: [1, 1, 0] });
  accessor('VEC2', 3, [0, 0, 1, 0, 0.5, 1]);
  if (animated) {
    const input = accessor('SCALAR', 3, [0, 1, 2], { min: [0], max: [2] });
    model.animations = ['Horizontal', 'Vertical'].map((name, index) => ({
      name,
      samplers: [{ input, output: accessor('VEC3', 3, [0, 0, 0, index ? 0 : 0.7, index ? 0.7 : 0, 0, 0, 0, 0]) }],
      channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
    }));
  }
  const bytes = Buffer.concat(chunks);
  if (!binary) {
    model.buffers = [{ byteLength, uri: 'data:application/octet-stream;base64,' + bytes.toString('base64') }];
    return Buffer.from(JSON.stringify(model));
  }

  // GLB v2 uses little-endian 32-bit headers and four-byte aligned chunks.
  model.buffers = [{ byteLength }];
  const text = JSON.stringify(model);
  const json = Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4));
  function header(...values) {
    const result = Buffer.alloc(values.length * 4);
    values.forEach((value, i) => result.writeUInt32LE(value, 4 * i));
    return result;
  }
  return Buffer.concat([
    header(0x46546c67, 2, 28 + json.length + bytes.length),
    header(json.length, 0x4e4f534a), json, header(bytes.length, 0x004e4942), bytes,
  ]);
}
