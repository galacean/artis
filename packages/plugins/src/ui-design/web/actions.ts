import type { CanvasActionProvider } from '../../canvas-actions.js';
import { isUIDesignCardSchema, isUIDesignCardReference, UI_DESIGN_EXTENSION_KEY } from './ui-design-card.js';
import type { UIDesignClient } from '../client.js';
import type { createDesignExports, UIArtifactExportOptions } from './ui-artifact-export.js';

export type DesignActionHost = {
  presentationLabel(): string;
  client(projectId: string): UIDesignClient;
  exporter(): ReturnType<typeof createDesignExports>;
  assets(projectId: string): UIArtifactExportOptions;
};

export function designActions(host: DesignActionHost): CanvasActionProvider {
  return item => {
    const reference = item.extension?.[UI_DESIGN_EXTENSION_KEY];

    if (!isUIDesignCardSchema(item) || !isUIDesignCardReference(reference) || reference.draftWorkflowId) { return []; }
    const ref = reference.artifactRef;

    const load = (projectId: string, signal: AbortSignal) => host.client(projectId).getUIArtifact(projectId, ref, signal);

    if (reference.kind === 'html') {
      return [{
        id: 'present', label: host.presentationLabel(), icon: 'play-circle', placements: ['toolbar', 'context-menu'],
        run: context => context.preview(async () => host.exporter().createUIArtifactPreviewBlob(
          await load(context.projectId, context.signal), host.assets(context.projectId),
        )),
      }];
    }

    return (['markdown', 'zip'] as const).map(format => ({
      id: format, label: format === 'markdown' ? 'Markdown' : 'ZIP', group: 'export', icon: format === 'markdown' ? 'swatchbook' : 'zip',
      placements: ['toolbar', 'context-menu'],
      async run(context) {
        const { fileName, blob } = await host.exporter().exportUIArtifact(
          await load(context.projectId, context.signal), format, host.assets(context.projectId),
        );

        context.download(fileName, blob);
      },
    }));
  };
}
