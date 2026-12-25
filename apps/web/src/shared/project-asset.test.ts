import { describe, expect, it } from 'vitest';
import { createResourceReference } from '@galacean/artis-app-protocol';
import { projectAssetURL, projectExportURL } from './project-asset';

describe('project resource addresses', () => {
  it.each([undefined, 'avif', 'mkv', 'custom', 'woff2'])('resolves opaque resources without a format or bucket enum: %s', extension => {
    const hash = 'a'.repeat(64);

    expect(projectAssetURL('project-a', createResourceReference(hash, extension))).toBe(`${__ARTIS_DEV_CONNECTION__!.baseURL}/v1/projects/project-a/resources/${hash}`);
  });
  it.each(['https://cdn.example/a.png', 'assets/uploads/a.png', '../objects/a', 'artis-resource:bad', `artis-resource:${'a'.repeat(64)}/../other`])('rejects references outside the resource namespace: %s', reference => {
    expect(projectAssetURL('project-a', reference)).toBeUndefined();
  });
  it('keeps download names separate from resource identity', () => {
    const reference = createResourceReference('a'.repeat(64), 'png');

    expect(projectExportURL('project-a', reference, '作品 图.png')).toContain('?download=1&name=%E4%BD%9C%E5%93%81%20%E5%9B%BE.png');
    expect(projectExportURL('project-a', reference, '../bad.png')).toBeUndefined();
  });
});
