import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { parseJSON } from '../json.js';
import { hash } from './files.js';
import { WorkspaceError } from '../protocol.js';
import { workspaceMediaTypes as formats } from '../media-types.js';
const exec = promisify(execFile);
const probes = new Map<string, {
  width?: number;
  height?: number;
  duration?: number;
}>();

export function mime(file: string): string {
  const extension = path.extname(file).slice(1).toLowerCase();

  return Object.hasOwn(formats, extension) ? formats[extension] : 'application/octet-stream';
}
/** Find the file extension corresponding to a specified media type. */
export function mediaTypeExtension(mediaType: string): string | undefined {
  return Object.entries(formats).find(([, type]) => type === mediaType)?.[0];
}
export function validateSignature(file: string, bytes: Uint8Array): void {
  const data = Buffer.from(bytes);
  const type = mime(file);
  const valid = type === 'image/png' ? data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : type === 'image/jpeg' ? data[0] === 255 && data[1] === 216
      : type === 'application/pdf' ? data.subarray(0, 5).toString() === '%PDF-'
        : type === 'model/gltf-binary' ? data.subarray(0, 4).toString() === 'glTF'
          : type === 'model/gltf+json' ? data.subarray(0, 1).toString() === '{'
        : type.endsWith('sheet') || type === 'application/zip' ? data[0] === 80 && data[1] === 75
          : data.length > 0;

  if (!valid) {
    throw new WorkspaceError('FORMAT_INVALID', `文件内容与类型不匹配：${file}`);
  }
}
export async function probeMedia(file: string, identity?: string): Promise<{
  width?: number;
  height?: number;
  duration?: number;
}> {
  if (identity && probes.has(identity)) {
    return probes.get(identity)!;
  }
  try {
    const { stdout } = await exec('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file], { timeout: 15000, maxBuffer: 1024 * 1024 });
    const parsed = parseJSON<{
      streams?: {
        width?: number;
        height?: number;
      }[];
      format?: {
        duration?: string;
      };
    }>(stdout);
    const stream = parsed.streams?.find(value => value.width && value.height);
    const duration = Number(parsed.format?.duration);
    const result = { ...(stream ? { width: stream.width, height: stream.height } : {}), ...(Number.isFinite(duration) && duration >= 0 ? { duration } : {}) };

    if (identity) {
      if (probes.size >= 4096) {
        probes.clear();
      }
      probes.set(identity, result);
    }

    return result;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {throw new WorkspaceError('MEDIA_TOOL_MISSING', '需要在工作区环境安装 ffprobe。');}
    throw new WorkspaceError('MEDIA_PROBE_FAILED', `无法解析媒体；请检查文件和 ffprobe：${path.basename(file)} (${error instanceof Error ? error.message.split('\n')[0] : 'unknown'})`);
  }
}
export async function derivePoster(file: string, contentHash: string, cache: string): Promise<Buffer> {
  const target = path.join(cache, `${hash(`${contentHash}:poster:v1`)}.png`);

  try {
    return await readFile(target);
  } catch { /* Build once, then cache by content identity. */ }
  await mkdir(cache, { recursive: true });
  try {
    await exec('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=min(960\\,iw):-2', '-y', target], { timeout: 30000, maxBuffer: 1024 * 1024 });
  } catch {
    throw new WorkspaceError('POSTER_FAILED', '封面提取失败；可提供有效 poster，或安装 ffmpeg 后重试。');
  }

  return readFile(target);
}
