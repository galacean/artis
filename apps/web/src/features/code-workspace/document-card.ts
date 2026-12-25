import type { CardTypeConfig, ItemSchema } from '@galacean/artis';
import { createProjectDocumentResources, mountDocument } from '@galacean/artis-app-client/renderer';
import type { ViewerAnnotations, DocumentDescriptor } from '@galacean/artis-app-client/renderer';
import { describeDocument } from '@galacean/artis-app-protocol';
import { packageResource } from './use-package-cards';
import type { MountPackage } from './use-package-cards';
import { cardChoice, cardKey, subscribeCards, viewerSelection, workspaceDocumentRegistry } from './document-open-with';
import '@galacean/artis-document-renderers/styles.css';
import { appPath } from '../../shared/app-path';
import { getLocale, translate as t } from '../../shared/i18n';
import './document-card.css';
import { AppClient } from '../../shared/api/app-client';
import { PROJECT_FILE_CARD } from '../../shared/project-file';
export { workspaceDocumentRegistry };
export function workspaceDocumentContext(projectId: string, item: Pick<ItemSchema, 'id' | 'name' | 'extension'>): {
  document: DocumentDescriptor;
  resources: ReturnType<typeof createProjectDocumentResources>;
  locale: string;
  archive(signal: AbortSignal): Promise<Blob>;
  attachmentLabels: { downloadOriginal: string; previewUnavailable: string; dependencyUnavailable: string };
} {
  const document = describeDocument(item);

  if (!document) { throw new Error('作品资源未就绪。'); }
  const resources = createProjectDocumentResources(new AppClient(), projectId, document);

  return {
    async archive(signal) {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();

      for (const file of document.files) {
        signal.throwIfAborted();
        zip.file(file.path, await resources.readBytes(file.path, signal));
      }

      return zip.generateAsync({ type: 'blob' });
    },
    document, locale: getLocale(), attachmentLabels: {
      downloadOriginal: t('settings:viewers.downloadOriginal'),
      previewUnavailable: t('settings:viewers.previewUnavailable'),
      dependencyUnavailable: t('settings:viewers.dependencyUnavailable'),
    }, resources,
  };
}
export function workspaceCardType(
  projectId: string, type: string, annotations: (id: string) => ViewerAnnotations, mountPackage?: MountPackage,
): CardTypeConfig {
  const mounted = new WeakMap<HTMLElement, () => void>();

  return {
    type, label: '作品文档', iconUrl: appPath('brand/artis-mark-light.svg'), autoHeight: false, editable: true, focusMode: 'fit',
    html: item => ({
      content: {
        kind: 'dom', target: 'host', render: container => {
          try {
            container.classList.add('workspace-document-host');
            const preview = container.ownerDocument.createElement('div');

            preview.style.cssText = 'width:100%;height:100%;overflow:auto';
            container.append(preview);
            const metadata = item.getExtension('artisWorkspace');
            const context = { annotation: annotations(item.id), ...workspaceDocumentContext(projectId, { id: item.id, name: item.name, extension: {
              artisWorkspace: metadata, artisFile: type === PROJECT_FILE_CARD ? item.getExtension('artisFile') : undefined,
            } }) };
            const resource = packageResource(context.document);

            if (resource && mountPackage) {
              mounted.set(container, mountPackage(preview, context.document, resource));

              return;
            }
            const key = cardKey(projectId, item.id);
            let choice = cardChoice(key);
            let dispose = mountDocument(preview, workspaceDocumentRegistry, context, viewerSelection(choice));
            const unsubscribe = subscribeCards(() => {
              const next = cardChoice(key);

              if (choice === next) { return; }
              choice = next;
              dispose();
              dispose = mountDocument(preview, workspaceDocumentRegistry, context, viewerSelection(choice));
            });

            mounted.set(container, () => { unsubscribe(); dispose(); });

          } catch (error) {
            container.textContent = error instanceof Error ? error.message : '预览不可用。';
          }
        }, cleanup: container => { mounted.get(container)?.(); mounted.delete(container); },
      },
    }),
  };
}
