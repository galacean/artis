import { ArtisItemType } from '@galacean/artis';
import type { CardTypeConfig, ItemSchema } from '@galacean/artis';
import type { PublishedView } from '@galacean/artis-app-protocol';
import { isDocumentPath, mountDocumentView } from '@galacean/artis-app-client/renderer';
import { AppClient } from '../../shared/api/app-client';
import { translate as t } from '../../shared/i18n';
import { appPath } from '../../shared/app-path';
import type { CanvasContribution } from '../canvas/use-artis-canvas-bridge';

type Reference = Pick<PublishedView, 'id' | 'revision' | 'contentHash'>;
function reference(value: unknown): Reference | undefined {
  const ref = value as Reference | undefined;

  return ref && typeof ref.id === 'string' && /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(ref.id) &&
    Number.isSafeInteger(ref.revision) && ref.revision > 0 && /^[a-f0-9]{64}$/.test(ref.contentHash) ? ref : undefined;
}

/** Published content stays available when the build contains no business readers. */
export function publishedReader(projectId: string): CanvasContribution {
  const client = new AppClient(undefined, projectId);

  return {
    connect() {
      const types: CardTypeConfig[] = [];
      const mounted = new Map<HTMLElement, () => void>();
      const show = async (container: HTMLElement, ref: Reference, signal: AbortSignal) => {
        const view = await client.getPublishedView(projectId, ref, signal);

        if (view.files.some(file => !isDocumentPath(file.path)) || view.files.reduce((size, file) => size + file.size, 0) > 32 * 1024 * 1024) {
          throw new Error('Invalid document package.');
        }
        const files = await Promise.all(view.files.map(async file => [file.path, await client.getPublishedFile(projectId, view, file.path, signal)] as const));
        const main = files.find(([name]) => name === view.entry)?.[1];

        if (!main || signal.aborted) { return; }
        const area = container.ownerDocument.createElement('div');
        const button = container.ownerDocument.createElement('button');

        area.style.cssText = 'width:100%;height:calc(100% - 36px);overflow:auto';
        button.className = 'secondary-button';
        button.type = 'button';
        button.textContent = t('settings:viewers.downloadOriginal') + (files.length > 1 ? ' · ZIP' : '');
        button.onclick = async () => {
          const link = container.ownerDocument.createElement('a');
          let output = main;

          if (files.length > 1) {
            const { default: JSZip } = await import('jszip');
            const zip = new JSZip();

            for (const [name, file] of files) { zip.file(name, file); }
            output = await zip.generateAsync({ type: 'blob' });
          }
          if (signal.aborted) { return; }
          link.download = files.length > 1 ? view.id + '.zip' : view.entry.split('/').pop()!;
          link.href = URL.createObjectURL(output);
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        };
        container.append(area, button);
        if (view.mediaType === 'text/html') {
          const contents = Object.fromEntries(await Promise.all(files.map(async ([name, file]) => [name, await file.text()])));
          const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline' data: blob:; font-src data: blob:; base-uri 'none'; form-action 'none'">`;

          if (signal.aborted) { return; }
          contents[view.entry] = policy + contents[view.entry];
          const cleanup = await mountDocumentView(area, { kind: 'html', files: contents, entry: view.entry, sandbox: '' });

          if (signal.aborted) { cleanup(); } else { signal.addEventListener('abort', cleanup, { once: true }); }
        } else if (view.mediaType.startsWith('text/')) {
          area.style.whiteSpace = 'pre-wrap';
          area.textContent = await main.text();
        }
      };

      const register = (type: string) => {
        if (types.some(card => card.type === type)) { return; }
        types.push({
          type, label: t('app:documentEditor.file'), iconUrl: appPath('brand/artis-mark-light.svg'), editable: true,
          autoHeight: false, autoScale: false, focusMode: 'fit',
          html: item => ({ content: {
            kind: 'dom', target: 'host',
            render(container) {
              const ref = reference(item.getExtension('artisPublished'));

              if (!ref) { return; }
              const controller = new AbortController();

              mounted.get(container)?.();
              mounted.set(container, () => controller.abort());
              void show(container, ref, controller.signal).catch(() => {
                if (!controller.signal.aborted) { container.textContent = t('settings:viewers.previewUnavailable'); }
              });
            },
            cleanup(container) { mounted.get(container)?.(); mounted.delete(container); },
          } }),
        });
      };

      return {
        types, persistent: () => true,
        async load(items: ItemSchema[]) {
          for (const item of items) {
            if (item.type === ArtisItemType.CARD && reference(item.extension?.artisPublished) &&
                item.property.cardType && !item.property.cardType.startsWith('artis.')) { register(item.property.cardType); }
          }
        },
        dispose() { for (const release of mounted.values()) { release(); } mounted.clear(); },
      };
    },
  };
}
