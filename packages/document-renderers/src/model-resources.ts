import type { DocumentContext } from '@galacean/artis-app-client/renderer';
import { GLTFTools } from '@vvfx/resource-detection';
import { addBounds, modelFrame } from './model-framing.js';
import type { Point } from './model-framing.js';

const modelLimit = 64 * 1024 * 1024;
const packageOrigin = 'https://artis-model.invalid/';
const packageURL = (file: string): URL => new URL(file.split('/').map(encodeURIComponent).join('/'), packageOrigin);

/** Resolve only files explicitly included in this frozen Document package. */
export function modelResourcePath(reference: string, entry: string, files: readonly { path: string }[]): string {
  if (!reference || /^(?:[a-z][a-z0-9+.-]*:|\/|\\)/i.test(reference) || /[?#\\]/.test(reference)) {
    throw new Error('Model dependencies must be relative files in the document package.');
  }
  const url = new URL(reference, packageURL(entry));
  const path = decodeURIComponent(url.pathname.slice(1));

  if (!files.some(file => file.path === path)) { throw new Error(`Missing model dependency: ${path}`); }

  return path;
}

// Only describe the glTF reader APIs used here. Its internal type imports
// are not exposed by the package's published entry point.
type Attribute = {
  getMin(target: number[]): number[];
  getMax(target: number[]): number[];
  getCount(): number;
  getElement(index: number, target: number[]): number[];
  getScalar(index: number): number;
};
type Primitive = {
  getAttribute(name: string): Attribute | null;
  getIndices(): Attribute | null;
  listTargets(): { getAttribute(name: string): Attribute | null; setName(name: string): void }[];
  getMode(): number;
  setAttribute(name: string, value: Attribute): void;
};
type ModelNode = {
  getName(): string;
  setName(name: string): void;
  getWorldMatrix(): number[];
  getMesh(): { listPrimitives(): Primitive[] } | null;
};

type ModelDocument = {
  getRoot(): {
    listNodes(): ModelNode[];
    listScenes(): { traverse(visit: (node: ModelNode) => void): void }[];
  };
  createAccessor(): { setType(type: 'VEC3'): { setArray(array: Float32Array): Attribute } };
};

type ModelJSON = {
  asset: { version: string };
  scene?: number;
  buffers?: { uri?: string }[];
  images?: { uri?: string }[];
  animations?: { name?: string }[];
};

function parseModelJSON(text: string): ModelJSON {
  const json: unknown = JSON.parse(text);

  if (json === null || typeof json !== 'object' || Array.isArray(json)) { throw new Error('Invalid glTF document.'); }
  for (const key of ['buffers', 'images'] as const) {
    const entries: unknown = (json as Record<string, unknown>)[key];

    if (entries === undefined) { continue; }
    if (!Array.isArray(entries) || !(entries as unknown[]).every(entry => {
      if (entry === null || typeof entry !== 'object') { return false; }
      const uri: unknown = (entry as Record<string, unknown>).uri;

      return uri === undefined || typeof uri === 'string';
    })) { throw new Error('Invalid glTF resources.'); }
  }

  if (!('asset' in json) || (json.asset as { version?: string } | undefined)?.version !== '2.0') {
    throw new Error('Expected a glTF 2.0 document.');
  }

  return json as ModelJSON;
}

/** Give the converter an in-memory resource map so it never resolves a URL itself. */
function decodeModel(bytes: Uint8Array) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const resources = Object.create(null) as Record<string, Uint8Array>;
  let text = bytes;

  if (bytes.byteLength >= 20 && data.getUint32(0, true) === 0x46546c67) {
    const end = 20 + data.getUint32(12, true);

    if (data.getUint32(4, true) !== 2 || data.getUint32(8, true) !== bytes.byteLength
      || data.getUint32(16, true) !== 0x4e4f534a || end > bytes.byteLength || end % 4 !== 0) {
      throw new Error('Invalid GLB container.');
    }
    text = bytes.subarray(20, end);
    if (end < bytes.byteLength) {
      const length = data.getUint32(end, true);

      if (data.getUint32(end + 4, true) !== 0x004e4942 || end + 8 + length > bytes.length) {
        throw new Error('Invalid GLB binary chunk.');
      }
      resources['@glb.bin'] = bytes.subarray(end + 8, end + 8 + length);
    }
  }

  return { json: parseModelJSON(new TextDecoder().decode(text)), resources };
}

// Unlit black triangles result if the GE lighting shader has no vertex normals.
function triangleNormals(positions: Attribute, indices: Attribute | null): Float32Array {
  const count = indices?.getCount() ?? positions.getCount();
  const values = new Float32Array(positions.getCount() * 3);
  const a: number[] = [], b: number[] = [], c: number[] = [];
  const vertex = (index: number) => indices?.getScalar(index) ?? index;

  for (let i = 0; i + 2 < count; i += 3) {
    const v0 = vertex(i), v1 = vertex(i + 1), v2 = vertex(i + 2);

    positions.getElement(v0, a);
    positions.getElement(v1, b);
    positions.getElement(v2, c);
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
    const u = c[0] - a[0], v = c[1] - a[1], w = c[2] - a[2];

    for (const index of [v0, v1, v2]) {
      values[index * 3] += y * w - z * v;
      values[index * 3 + 1] += z * u - x * w;
      values[index * 3 + 2] += x * v - y * u;
    }
  }
  for (let i = 0; i < values.length; i += 3) {
    const length = Math.hypot(values[i], values[i + 1], values[i + 2]) || 1;

    values[i] /= length;
    values[i + 1] /= length;
    values[i + 2] /= length;
  }

  return values;
}

export async function loadDocumentModel(context: DocumentContext) {
  const { document, resources, signal } = context;
  const cache = new Map<string, Uint8Array>();
  let total = 0;
  const read = async (path: string): Promise<Uint8Array> => {
    const cached = cache.get(path);

    if (cached) { return cached; }
    const file = document.files.find(entry => entry.path === path);

    if (!file || total + file.size > modelLimit) { throw new Error('Model exceeds the 64 MiB preview limit.'); }
    signal.throwIfAborted();
    const bytes = await resources.readBytes(path, signal);

    signal.throwIfAborted();
    total += bytes.byteLength;
    if (total > modelLimit) { throw new Error('Model exceeds the 64 MiB preview limit.'); }
    cache.set(path, bytes);

    return bytes;
  };
  const input = decodeModel(await read(document.entry));

  for (const { uri } of [...input.json.buffers ?? [], ...input.json.images ?? []]) {
    if (uri === undefined || uri.startsWith('data:')) { continue; }
    const path = modelResourcePath(uri, document.entry, document.files);

    input.resources[uri] = await read(path);
  }

  const reader = GLTFTools.IO as { readJSON(data: typeof input): Promise<ModelDocument> };
  const doc = await reader.readJSON(input);

  signal.throwIfAborted();
  const root = doc.getRoot();
  const index = input.json.scene ?? 0;
  const scene = root.listScenes().at(index);
  const corners: Point[] = [];

  if (!scene) { throw new Error('Missing glTF scene.'); }
  // GE 2.11 caches animation targets in a plain object. Let GLTFTools assign
  // safe unique names to these keys along with unnamed, duplicate and slash-containing nodes.
  for (const node of root.listNodes()) {
    if (Object.hasOwn(Object.prototype, node.getName())) { node.setName(''); }
  }
  scene.traverse(node => {
    const mesh = node.getMesh();

    if (!mesh) { return; }
    const matrix = node.getWorldMatrix();

    for (const primitive of mesh.listPrimitives()) {
      const positions = primitive.getAttribute('POSITION');

      if (!positions) { continue; }
      const min = positions.getMin([]), max = positions.getMax([]);

      // GE binds POSITION_BS0 etc. by index, not by authored target label.
      primitive.listTargets().forEach((target, i) => {
        target.setName(String(i));
        const offset = target.getAttribute('POSITION');

        if (!offset) { return; }
        const lo = offset.getMin([]), hi = offset.getMax([]);

        for (let axis = 0; axis < 3; axis++) {
          min[axis] += Math.min(0, lo[axis]);
          max[axis] += Math.max(0, hi[axis]);
        }
      });
      addBounds(corners, min, max, matrix);
      if (primitive.getMode() === 4 && !primitive.getAttribute('NORMAL')) {
        const normals = triangleNormals(positions, primitive.getIndices());

        primitive.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normals));
      }
    }
  });
  const frame = modelFrame(corners);
  const resource = GLTFTools.processGLTFForEditorECS(doc, input);

  resource.scenes = [resource.scenes[index]];

  return { frame, resource, names: input.json.animations?.map(clip => clip.name?.trim() ?? '') ?? [] };
}
