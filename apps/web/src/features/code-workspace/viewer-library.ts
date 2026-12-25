import { createBuiltinDocumentRenderers } from '@galacean/artis-document-renderers';
import { DocumentRendererRegistry } from '@galacean/artis-app-client/renderer';
import { pdfWorkerUrl } from 'virtual:artis-document-assets';
import { appPath } from '../../shared/app-path';

export const workspaceDocumentRegistry = new DocumentRendererRegistry();
const preset = createBuiltinDocumentRenderers({ pdfWorkerUrl, pdfAssetsUrl: appPath('pdfjs/') });

for (const reader of preset) { workspaceDocumentRegistry.register(reader); }
