import { describe, expect, it } from 'vitest';
import { mediaTypeExtension } from '../src/node/media.js';
import { mime, validateSignature } from '../src/node/media.js';

describe('future document media types', () => {
  it('keeps portable MIME identity for formats that do not have a renderer yet', () => {
    expect(mime('report.docx')).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    expect(mime('scene.glb')).toBe('model/gltf-binary');
    expect(mime('scene.gltf')).toBe('model/gltf+json');
    expect(mediaTypeExtension('application/vnd.openxmlformats-officedocument.presentationml.presentation')).toBe('pptx');
  });

  it('validates GLB and glTF signatures before accepting a Document resource', () => {
    expect(() => validateSignature('scene.glb', Buffer.from('glTF\x02\x00\x00\x00'))).not.toThrow();
    expect(() => validateSignature('scene.gltf', Buffer.from('{"asset":{"version":"2.0"}}'))).not.toThrow();
    expect(() => validateSignature('scene.glb', Buffer.from('invalid'))).toThrow('文件内容与类型不匹配');
  });
});
