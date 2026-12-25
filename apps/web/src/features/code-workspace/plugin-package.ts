import {
  canonicalSerialize,
  pluginText,
  pluginMessages,
  parsePluginPackage,
  pluginPackageLimit,
} from '@galacean/artis-app-protocol';
import type { PluginLocales, PluginPackage, PluginCatalog, RendererDescriptor } from '@galacean/artis-app-protocol';
import type { AppClient } from '@galacean/artis-app-client';
import type { DocumentRendererPlugin } from '@galacean/artis-app-client/renderer';
import { workspaceMediaTypes } from '@galacean/artis-workspace';
import { assertBundledViewer } from '@galacean/artis-workspace';
import { mountViewer } from './viewer-frame';
export { UnbundledViewerError } from '@galacean/artis-workspace';

export async function readPluginPackage(input: Blob | string): Promise<PluginPackage> {
  let file: Blob;

  if (typeof input === 'string') {
    const url = new URL(input);
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);

    if (url.username || url.password || !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) {
      throw new Error('Invalid viewer URL');
    }
    const response = await fetch(url, {
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12000),
    });

    if (!response.ok || !response.body) { throw new Error('Viewer download failed'); }
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;

    while (true) {
      const { value, done } = await reader.read();

      if (done) { break; }
      size += value.byteLength;
      if (size > pluginPackageLimit) {
        await reader.cancel();
        throw new Error('Plugin too large');
      }
      chunks.push(value);
    }
    file = new Blob(chunks);
  } else { file = input; }
  if (file.size > pluginPackageLimit) { throw new Error('Plugin too large'); }

  return parsePluginPackage(JSON.parse(await file.text()), assertBundledViewer);
}

export type ReviewedPackage = { pkg: PluginPackage; fingerprint: string };

export function packageStatus({ pkg, fingerprint }: ReviewedPackage, catalog: PluginCatalog) {
  const id = 'user-' + pkg.id;
  const installed = catalog.installed.find(item => item.id === id);

  if (!installed) { return 'available'; }
  if (installed.userPackage?.fingerprint !== fingerprint) { return 'conflict'; }

  return catalog.enabled.some(item => item.id === id) ? 'active' : 'disabled';
}

export async function identifyPackage(pkg: PluginPackage): Promise<ReviewedPackage> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalSerialize(pkg)));
  const fingerprint = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');

  return { pkg, fingerprint };
}

export async function readProjectPackage(client: AppClient, projectId: string, resource: { hash: string; size: number }, signal: AbortSignal): Promise<ReviewedPackage> {
  if (resource.size > pluginPackageLimit || !/^[a-f0-9]{64}$/.test(resource.hash)) { throw new Error('Invalid package resource'); }
  const response = await client.transport.fetch(client.projectResourceURL(projectId, resource.hash), { signal });

  if (!response.ok) { throw new Error('Package unavailable'); }
  const file = await response.blob();

  if (file.size !== resource.size) { throw new Error('Invalid package size'); }

  return identifyPackage(await readPluginPackage(file));
}

export function packageRenderer(client: AppClient, pluginId: string, version: string, viewer: RendererDescriptor, locale: string, locales?: PluginLocales): DocumentRendererPlugin {
  const label = pluginText(locales, locale, viewer.nameKey, viewer.name);
  const messages = pluginMessages(locales, locale);
  const mediaTypes = new Set(viewer.mediaTypes);

  for (const extension of viewer.extensions) {
    const key = extension.slice(1);

    if (Object.hasOwn(workspaceMediaTypes, key)) { mediaTypes.add(workspaceMediaTypes[key]); }
  }

  return {
    id: pluginId + '.' + viewer.id + '.' + viewer.hash, version, label,
    viewTypes: viewer.mediaTypes.length ? [pluginId + '.' + viewer.id] : undefined,
    source: 'third-party', target: 'document', manualOnly: true, priority: 0,
    mediaTypes: [...mediaTypes], extensions: viewer.extensions, capabilities: { read: true, edit: false },
    load: async () => ({
      render: async context => {
        const { document, resources, signal } = context;
        const [{ script }, bytes] = await Promise.all([
          client.getPluginRenderer(pluginId, viewer.hash, signal), resources.readBytes(document.entry, signal),
        ]);

        assertBundledViewer(script);
        const file = { name: document.entry.split('/').pop()!, mediaType: document.mediaType, bytes };

        return { kind: 'dom', mount: container => mountViewer(container, { script, label, messages }, file, { ...context, locale }) };
      },
    }),
  };
}
