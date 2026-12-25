import { parseResourceReference, RESOURCE_REFERENCE_TOKEN_PATTERN } from '@galacean/artis-app-protocol';
import JSZip from 'jszip';
import type { UIArtifactDocumentResponse } from '../protocol.js';

type UIArtifactDocument = UIArtifactDocumentResponse['artifact']

import type { UIArtifactExportFormat } from './ui-design-card.js';
export type { UIArtifactExportFormat } from './ui-design-card.js';

/** Generate the export file and delivery information. */
export type UIArtifactExportResult = {
  fileName: string;
  blob: Blob;
}

const REMOTE_URL = /^(?:https?:|blob:|file:|\/\/)/i;
const PROJECT_ASSET_REFERENCE = RESOURCE_REFERENCE_TOKEN_PATTERN;
const ASSET_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

/** Export interface assets with format and resource processing settings selected. */
export type UIArtifactExportOptions = {
  /** Read bytes from a file using stable project resources. */
  loadAsset?: (path: string) => Promise<Blob>;
}

type MessageKey =
  | 'chat:uiArtifactExport.designSpecificationProductLacksDesignMd'
  | 'chat:uiArtifactExport.designSpecificationsOnlySupportMarkdownOrZip'
  | 'chat:uiArtifactExport.doctypeHtmlHtmlLangZhCnHead'
  | 'chat:uiArtifactExport.htmlPrototypeIsMissingScriptDependency'
  | 'chat:uiArtifactExport.htmlPrototypeLacksStyleSheetDependency'
  | 'chat:uiArtifactExport.htmlPrototypeLacksValidEntryFile'
  | 'chat:uiArtifactExport.htmlPrototypeOnlySupportsSingleFileHtml'
  | 'chat:uiArtifactExport.onlyCompletedHtmlPrototypesCanBeExported'
  | 'chat:uiArtifactExport.onlyHtmlPrototypesSupportBrowserPreview'
  | 'chat:uiArtifactExport.productContainsUnsafeFilePath'
  | 'chat:uiArtifactExport.prototypeContainsUnsupportedResourceReference'
  | 'chat:uiArtifactExport.prototypeContainsVideoOrAudioResourcesAnd'
  | 'chat:uiArtifactExport.prototypeReferencesProjectResourcesButDoesNot'
  | 'chat:uiArtifactExport.resourceReferenceExceedsProductDirectory'
  | 'chat:uiArtifactExport.scriptReferenceIsMissingSrc'
  | 'chat:uiArtifactExport.singleFileHtmlStillContainsUninlinedResources'
  | 'chat:uiArtifactExport.styleSheetContainsImportOrResourceReference'
  | 'chat:uiArtifactExport.styleSheetReferenceIsMissingHref';

/** Bind translation, error handling, and HTML processing strategies to create a works export operation. */
export function createDesignExports({ t, LocalizedError, secureUIArtifactHTML }: {
  t(key: 'chat:uiArtifactExport.doctypeHtmlHtmlLangZhCnHead', values: { value1: string }): string;
  LocalizedError: new (key: MessageKey, values?: Record<string, string | number>) => Error;
  secureUIArtifactHTML(html: string, projectId?: string): string;
}) {
  async function exportUIArtifact (
    artifact: UIArtifactDocument,
    format: UIArtifactExportFormat,
    options: UIArtifactExportOptions = {},
  ): Promise<UIArtifactExportResult> {
    const files = validateFiles(artifact.files);
    const baseName = safeFileName(artifact.title);

    if (format === 'zip') {
      const zip = new JSZip();

      await addReferencedAssets(zip, '', files, options);
      zip.file('artifact-manifest.json', JSON.stringify(createArtifactManifest(artifact), null, 2));

      return {
        fileName: `${baseName}-r${artifact.artifactRef.revision}.zip`,
        blob: await zip.generateAsync({ type: 'blob' }),
      };
    }

    if (artifact.kind === 'design-system') {
      if (format !== 'markdown') {
        throw new LocalizedError('chat:uiArtifactExport.designSpecificationsOnlySupportMarkdownOrZip');
      }
      const markdown = files['DESIGN.md'];

      if (markdown === undefined) {
        throw new LocalizedError('chat:uiArtifactExport.designSpecificationProductLacksDesignMd');
      }

      return { fileName: `${baseName}.md`, blob: new Blob([markdown], { type: 'text/markdown;charset=utf-8' }) };
    }

    if (format !== 'html') {
      throw new LocalizedError('chat:uiArtifactExport.htmlPrototypeOnlySupportsSingleFileHtml');
    }
    if (!artifact.entry || files[artifact.entry] === undefined) {
      throw new LocalizedError('chat:uiArtifactExport.htmlPrototypeLacksValidEntryFile');
    }

    const inlinedFiles = await inlineProjectAssets(files, options);

    return {
      fileName: `${baseName}.html`,
      blob: new Blob([inlineHTMLArtifact(artifact.entry, inlinedFiles)], { type: 'text/html;charset=utf-8' }),
    };
  }

  async function exportUIArtifacts (
    artifacts: UIArtifactDocument[],
    format: 'html' | 'zip',
    options: UIArtifactExportOptions = {},
  ): Promise<UIArtifactExportResult[]> {
    if (artifacts.length === 0 || artifacts.some(artifact => artifact.kind !== 'html')) {
      throw new LocalizedError('chat:uiArtifactExport.onlyCompletedHtmlPrototypesCanBeExported');
    }
    if (format === 'html') {
      const results = await Promise.all(artifacts.map(artifact => exportUIArtifact(artifact, 'html', options)));
      const usedNames = new Set<string>();

      return results.map(result => ({ ...result, fileName: uniqueFileName(result.fileName, usedNames) }));
    }
    if (artifacts.length === 1) {
      return [await exportUIArtifact(artifacts[0], 'zip', options)];
    }

    const zip = new JSZip();
    const usedDirectories = new Set<string>();

    for (const artifact of artifacts) {
      const directory = uniqueFileName(`${safeFileName(artifact.title)}-r${artifact.artifactRef.revision}`, usedDirectories);
      const files = validateFiles(artifact.files);

      await addReferencedAssets(zip, `${directory}/`, files, options);
      zip.file(`${directory}/artifact-manifest.json`, JSON.stringify(createArtifactManifest(artifact), null, 2));
    }

    return [{
      fileName: 'ui-prototypes.zip',
      blob: await zip.generateAsync({ type: 'blob' }),
    }];
  }

  async function createUIArtifactPreviewBlob (
    artifact: UIArtifactDocument,
    options: UIArtifactExportOptions = {},
  ): Promise<Blob> {
    if (artifact.kind !== 'html') {
      throw new LocalizedError('chat:uiArtifactExport.onlyHtmlPrototypesSupportBrowserPreview');
    }
    const exported = await exportUIArtifact(artifact, 'html', options);
    const srcdoc = secureUIArtifactHTML(await exported.blob.text())
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')
      .replaceAll('<', '&lt;');
    const preview = t('chat:uiArtifactExport.doctypeHtmlHtmlLangZhCnHead', { value1: srcdoc });

    return new Blob([preview], { type: 'text/html;charset=utf-8' });
  }

  function collectAssetPaths (files: Record<string, string>): string[] {
    const paths = new Set<string>();

    for (const content of Object.values(files)) {
      content.match(PROJECT_ASSET_REFERENCE)?.forEach(path => paths.add(path));
    }

    return [...paths];
  }

  async function addReferencedAssets (
    zip: JSZip,
    prefix: string,
    files: Record<string, string>,
    options: UIArtifactExportOptions,
  ): Promise<void> {
    const paths = collectAssetPaths(files);

    if (paths.length && !options.loadAsset) { throw new LocalizedError('chat:uiArtifactExport.prototypeReferencesProjectResourcesButDoesNot'); }
    const destinations = new Map(paths.map(reference => {
      const resource = parseResourceReference(reference)!;

      return [reference, `resources/${resource.hash}${resource.extension ? '.' + resource.extension : ''}`];
    }));
    const blobs = await Promise.all(paths.map(reference => options.loadAsset!(reference)));

    paths.forEach((reference, index) => zip.file(prefix + destinations.get(reference)!, blobs[index]));
    for (const [name, content] of Object.entries(files)) {
      const parent = name.split('/').length - 1;
      const relativePrefix = '../'.repeat(parent);

      zip.file(prefix + name, content.replace(PROJECT_ASSET_REFERENCE, reference => relativePrefix + destinations.get(reference)!));
    }
  }

  async function inlineProjectAssets (
    files: Record<string, string>,
    options: UIArtifactExportOptions,
  ): Promise<Record<string, string>> {
    const paths = collectAssetPaths(files);

    if (paths.length === 0) {return files;}
    if (paths.some(path => /\.(?:mp4|mp3|wav|mov|webm)$/.test(path))) {
      throw new LocalizedError('chat:uiArtifactExport.prototypeContainsVideoOrAudioResourcesAnd');
    }
    if (!options.loadAsset) {throw new LocalizedError('chat:uiArtifactExport.prototypeReferencesProjectResourcesButDoesNot');}
    const uris = new Map<string, string>();

    await Promise.all(paths.map(async path => {
      const blob = await options.loadAsset!(path);
      const mime = blob.type || ASSET_MIME[path.slice(path.lastIndexOf('.') + 1)] || 'application/octet-stream';
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';

      for (let index = 0; index < bytes.length; index += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
      }
      uris.set(path, `data:${mime};base64,${btoa(binary)}`);
    }));

    return Object.fromEntries(Object.entries(files).map(([path, content]) => [
      path,
      content.replace(PROJECT_ASSET_REFERENCE, reference => uris.get(reference) ?? reference),
    ]));
  }

  function validateFiles (input: Record<string, string>): Record<string, string> {
    const files: Record<string, string> = {};

    for (const [path, content] of Object.entries(input)) {
      if (!path || path.startsWith('/') || path.includes('\\') || path.split('/').some(segment => segment === '..' || segment === '')) {
        throw new LocalizedError('chat:uiArtifactExport.productContainsUnsafeFilePath', { value1: path || '(empty)' });
      }
      files[path] = content;
    }

    return files;
  }

  function inlineHTMLArtifact (entry: string, files: Record<string, string>): string {
    const entryDirectory = entry.includes('/') ? entry.slice(0, entry.lastIndexOf('/') + 1) : '';
    let html = files[entry];

    html = html.replace(
      /<link\b([^>]*\brel\s*=\s*["']stylesheet["'][^>]*)>/gi,
      (tag, attributes: string) => {
        const href = readAttribute(attributes, 'href');

        if (!href) {
          throw new LocalizedError('chat:uiArtifactExport.styleSheetReferenceIsMissingHref');
        }
        const path = resolveDependency(entryDirectory, href);
        const css = files[path];

        if (css === undefined) {
          throw new LocalizedError('chat:uiArtifactExport.htmlPrototypeLacksStyleSheetDependency', { value1: path });
        }
        assertCSSDependencies(css, path);

        return `<style data-ui-export-source="${escapeAttribute(path)}">${css.replaceAll('</style', '<\\/style')}</style>`;
      },
    );
    html = html.replace(
      /<script\b([^>]*\bsrc\s*=\s*["'][^"']+["'][^>]*)>\s*<\/script>/gi,
      (tag, attributes: string) => {
        const source = readAttribute(attributes, 'src');

        if (!source) {
          throw new LocalizedError('chat:uiArtifactExport.scriptReferenceIsMissingSrc');
        }
        const path = resolveDependency(entryDirectory, source);
        const script = files[path];

        if (script === undefined) {
          throw new LocalizedError('chat:uiArtifactExport.htmlPrototypeIsMissingScriptDependency', { value1: path });
        }

        return `<script data-ui-export-source="${escapeAttribute(path)}">${script.replaceAll('</script', '<\\/script')}</script>`;
      },
    );
    html = html.replace(/\sdata-ui-(?:loading|editing|patch-[\w-]+)=(["'])[\s\S]*?\1/gi, '');
    assertNoUnsupportedHTMLDependencies(html);

    return html;
  }

  function readAttribute (attributes: string, name: string): string | undefined {
    return new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(attributes)?.[1];
  }

  function resolveDependency (directory: string, reference: string): string {
    if (REMOTE_URL.test(reference) || reference.startsWith('/') || reference.startsWith('data:')) {
      throw new LocalizedError('chat:uiArtifactExport.prototypeContainsUnsupportedResourceReference', { value1: reference });
    }
    const segments: string[] = [];

    for (const segment of `${directory}${reference}`.split('/')) {
      if (segment === '.' || segment === '') {continue;}
      if (segment === '..') {
        if (!segments.pop()) {throw new LocalizedError('chat:uiArtifactExport.resourceReferenceExceedsProductDirectory', { value1: reference });}
      } else {
        segments.push(segment);
      }
    }

    return segments.join('/');
  }

  function assertCSSDependencies (css: string, path: string): void {
    if (/@import\b/i.test(css) || /url\(\s*(['"]?)(?!data:)[^)]+\1\s*\)/i.test(css)) {
      throw new LocalizedError('chat:uiArtifactExport.styleSheetContainsImportOrResourceReference', { value1: path });
    }
  }

  function assertNoUnsupportedHTMLDependencies (html: string): void {
    const dependency = /\b(?:src|href)\s*=\s*["']([^"'#]+)["']/gi;
    let match: RegExpExecArray | null;

    while ((match = dependency.exec(html)) !== null) {
      const reference = match[1];

      if (!reference.startsWith('data:') && !reference.startsWith('mailto:') && !reference.startsWith('tel:')) {
        throw new LocalizedError('chat:uiArtifactExport.singleFileHtmlStillContainsUninlinedResources', { value1: reference });
      }
    }
  }

  function safeFileName (title: string): string {
    const value = title.trim().replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);

    return value || 'ui-artifact';
  }

  function createArtifactManifest (artifact: UIArtifactDocument): Record<string, unknown> {
    return {
      artifactRef: artifact.artifactRef,
      kind: artifact.kind,
      renderer: artifact.renderer,
      title: artifact.title,
      ...(artifact.entry ? { entry: artifact.entry } : {}),
    };
  }

  function uniqueFileName (fileName: string, usedNames: Set<string>): string {
    const extensionIndex = fileName.lastIndexOf('.');
    const baseName = extensionIndex > 0 ? fileName.slice(0, extensionIndex) : fileName;
    const extension = extensionIndex > 0 ? fileName.slice(extensionIndex) : '';
    let candidate = fileName;
    let suffix = 2;

    while (usedNames.has(candidate)) {
      candidate = `${baseName}-${suffix}${extension}`;
      suffix += 1;
    }
    usedNames.add(candidate);

    return candidate;
  }

  function escapeAttribute (value: string): string {
    return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
  }

  return {
    exportUIArtifact,
    exportUIArtifacts,
    createUIArtifactPreviewBlob,
  };
}
