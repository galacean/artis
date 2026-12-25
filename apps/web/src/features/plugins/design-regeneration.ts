import type { UIArtifactSummary } from '@galacean/artis-plugins/ui-design/protocol';
import { translate as t } from '../../shared/i18n';
import type { AssetRegeneration } from '../chat/model/asset-regeneration';

export function uiArtifactRegeneration (artifact: UIArtifactSummary, viewport: { width: number; height: number }, workflowId: string): AssetRegeneration {
  return {
    message: t('chat:assetRegeneration.regenerate', { value1: artifact.title }),
    task: { kind: 'plugin', pluginId: 'ui-design', action: 'create', input: {
      output: artifact.kind,
      device: viewport.width < 768 ? 'mobile' : 'desktop',
      viewport,
      targetArtifact: { id: artifact.id, revision: artifact.revision },
      sourceWorkflowId: workflowId,
      revisionMode: 'new-variant',
      referenceArtifactIds: [artifact.id],
    } },
  };
}
