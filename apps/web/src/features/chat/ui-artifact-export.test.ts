import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import type { UIArtifactDocumentResponse } from '@galacean/artis-plugins/ui-design/protocol';
import { designExports } from './ui-artifact-export';

const { createUIArtifactPreviewBlob, exportUIArtifact, exportUIArtifacts } = designExports!;

const htmlArtifact: UIArtifactDocumentResponse['artifact'] = {
  artifactRef: { id: 'artifact-1', revision: 2, contentHash: 'a'.repeat(64) },
  kind: 'html',
  renderer: 'html',
  title: 'Status / panel',
  entry: 'index.html',
  files: {
    'index.html': '<html><head><link rel="stylesheet" href="styles/tokens.css"></head><body data-ui-loading="true"><h1>Status</h1><script src="scripts/app.js"></script></body></html>',
    'styles/tokens.css': ':root { color: #123456; }',
    'scripts/app.js': 'document.body.dataset.ready = "true";',
  },
};

describe('exportUIArtifact', () => {
  it('uses the loaded resource MIME rather than a misleading reference suffix', async () => {
    const reference = `artis-resource:${'a'.repeat(64)}.jpg`;
    const artifact = { ...htmlArtifact, files: { 'index.html': `<img src="${reference}">` } };
    const exported = await exportUIArtifact(artifact, 'html', { loadAsset: async () => new Blob(['png'], { type: 'image/png' }) });

    expect(await exported.blob.text()).toContain('data:image/png;base64,cG5n');
  });
  it('creates a standalone HTML file with local CSS and scripts inlined', async () => {
    const result = await exportUIArtifact(htmlArtifact, 'html');
    const content = await result.blob.text();

    expect(result.fileName).toBe('Status _ panel.html');
    expect(content).toContain('<style data-ui-export-source="styles/tokens.css">');
    expect(content).toContain('<script data-ui-export-source="scripts/app.js">');
    expect(content).not.toContain('data-ui-loading');
    expect(content).not.toContain('href="styles/');
  });

  it('preserves canonical files and metadata in ZIP export', async () => {
    const result = await exportUIArtifact(htmlArtifact, 'zip');
    const zip = await JSZip.loadAsync(result.blob);

    expect(result.fileName).toBe('Status _ panel-r2.zip');
    await expect(zip.file('index.html')?.async('string')).resolves.toBe(htmlArtifact.files['index.html']);
    await expect(zip.file('artifact-manifest.json')?.async('string')).resolves.toContain('"revision": 2');
  });

  it('merges multiple HTML artifacts into one ZIP with isolated asset folders', async () => {
    const secondArtifact = {
      ...htmlArtifact,
      artifactRef: { ...htmlArtifact.artifactRef, id: 'artifact-2' },
      title: 'Secondary panel',
      files: { 'index.html': '<main>Secondary</main>' },
    };
    const [result] = await exportUIArtifacts([htmlArtifact, secondArtifact], 'zip');
    const zip = await JSZip.loadAsync(result.blob);

    expect(result.fileName).toBe('ui-prototypes.zip');
    await expect(zip.file('Status _ panel-r2/index.html')?.async('string')).resolves.toBe(htmlArtifact.files['index.html']);
    await expect(zip.file('Secondary panel-r2/index.html')?.async('string')).resolves.toBe(secondArtifact.files['index.html']);
    await expect(zip.file('Status _ panel-r2/artifact-manifest.json')?.async('string')).resolves.toContain('artifact-1');
    await expect(zip.file('Secondary panel-r2/artifact-manifest.json')?.async('string')).resolves.toContain('artifact-2');
  });

  it('keeps the existing root-level ZIP layout for one HTML artifact', async () => {
    const [result] = await exportUIArtifacts([htmlArtifact], 'zip');
    const zip = await JSZip.loadAsync(result.blob);

    expect(result.fileName).toBe('Status _ panel-r2.zip');
    await expect(zip.file('index.html')?.async('string')).resolves.toBe(htmlArtifact.files['index.html']);
    await expect(zip.file('artifact-manifest.json')?.async('string')).resolves.toContain('artifact-1');
  });

  it('returns separate standalone HTML files for multiple artifacts', async () => {
    const secondArtifact = {
      ...htmlArtifact,
      artifactRef: { ...htmlArtifact.artifactRef, id: 'artifact-2' },
      title: 'Secondary panel',
      files: { 'index.html': '<main>Secondary</main>' },
    };
    const results = await exportUIArtifacts([htmlArtifact, secondArtifact], 'html');

    expect(results.map(result => result.fileName)).toEqual(['Status _ panel.html', 'Secondary panel.html']);
    await expect(results[1].blob.text()).resolves.toContain('<main>Secondary</main>');
  });

  it('bundles referenced project assets into ZIP and data-URI inlines them in HTML', async () => {
    const path = 'artis-resource:36feaddb488e3a72fd1a9cd79f95d07972d3d594f005c16e7eca2a1d4093a198.png';
    const artifact = { ...htmlArtifact, files: { 'index.html': `<img src="${path}">` } };
    const loadAsset = async () => new Blob(['png']);
    const zip = await JSZip.loadAsync((await exportUIArtifact(artifact, 'zip', { loadAsset })).blob);
    const html = await (await exportUIArtifact(artifact, 'html', { loadAsset })).blob.text();

    await expect(zip.file('resources/' + path.slice('artis-resource:'.length))?.async('string')).resolves.toBe('png');
    expect(html).toContain('src="data:image/png;base64,cG5n"');
  });

  it('creates an isolated browser preview with inlined resources and CSP', async () => {
    const preview = await createUIArtifactPreviewBlob(htmlArtifact);
    const html = await preview.text();

    expect(preview.type).toBe('text/html;charset=utf-8');
    expect(html).toContain('sandbox="allow-scripts"');
    expect(html).toContain('srcdoc=');
    expect(html).toContain("script-src 'unsafe-inline' blob:");
    expect(html).toContain('data-ui-export-source=&quot;styles/tokens.css&quot;');
    await expect(createUIArtifactPreviewBlob({ ...htmlArtifact, kind: 'design-system', renderer: 'design-system' })).rejects.toThrow('仅 HTML');
  });

  it('loads referenced project assets for the browser preview', async () => {
    const artifact = { ...htmlArtifact, files: { 'index.html': '<img src="artis-resource:36feaddb488e3a72fd1a9cd79f95d07972d3d594f005c16e7eca2a1d4093a198.png">' } };
    const preview = await createUIArtifactPreviewBlob(artifact, { loadAsset: async () => new Blob(['png']) });
    const html = await preview.text();

    expect(html).toContain('data:image/png;base64,cG5n');
  });

  it('exports design-system Markdown and rejects unsafe or missing dependencies', async () => {
    const markdown = await exportUIArtifact({
      ...htmlArtifact,
      kind: 'design-system',
      renderer: 'design-system',
      entry: undefined,
      files: { 'DESIGN.md': '# Design' },
    }, 'markdown');

    await expect(markdown.blob.text()).resolves.toBe('# Design');
    await expect(exportUIArtifact({
      ...htmlArtifact,
      files: { 'index.html': '<link rel="stylesheet" href="../secret.css">' },
    }, 'html')).rejects.toThrow('越出产物目录');
    await expect(exportUIArtifact({
      ...htmlArtifact,
      files: { 'index.html': '<script src="https://example.com/app.js"></script>' },
    }, 'html')).rejects.toThrow('不支持的资源引用');
  });
});
