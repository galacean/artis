import { useMemo } from 'react';
import type { ComponentProps } from 'react';
import { createDesignClient } from '../../shared/api/design-client';
import { extensions } from '../../shared/extensions';
import { projectAssetURL } from '../../shared/project-asset';
import { usePlugin } from '../../shared/plugins';
import { cards } from '../canvas/ui-design-card';
import { designAssetLoader } from '../canvas/design-action-host';
import { useUIDesign } from '../canvas/use-ui-design';
import { designExports } from '../chat/ui-artifact-export';
import { UIArtifactTaskCard, UIWorkflowTaskCard } from '../chat/ui-workflow-card';
import { uiArtifactRegeneration } from './design-regeneration';
import { uiQualityRevision } from '../chat/model/ui-quality-revision';
import { designComposer } from './design-composer';
import { designExport } from './design-export';
import type { CanvasContribution } from '../canvas/use-artis-canvas-bridge';
import type { SessionInput, WorkspaceSession, RenderPluginBlock } from './session';

const client = createDesignClient();

/** Keep the card reader alive when the service disables creation or finishes a leased run. */
export function useWorkspaceCanvas(projectId: string) {
  return useMemo(() => {
    const design = extensions!.design.createDesignCanvas(projectId, client!, cards!, projectAssetURL);

    return { design, contributions: [design] as readonly CanvasContribution[] };
  }, [projectId]);
}

export function useWorkspaceSession(input: SessionInput, { design }: ReturnType<typeof useWorkspaceCanvas>): WorkspaceSession {
  const { projectId, conversationId, messages, present, activeRunId, canvas } = input;
  const enabled = usePlugin('ui-design');
  const ui = useUIDesign(projectId, conversationId, messages, { ...design, status: canvas.status }, enabled && present, present ? activeRunId : undefined);

  return {
    ...enabled && designComposer!.designSession({
      uiDesignDraft: ui.draft, uiDesignSystems: ui.context?.designSystems ?? [],
      recoverableUIWorkflows: ui.recoverableWorkflows, onAbandonUIWorkflow: ui.abandonWorkflow,
      uiDesignLoading: ui.loading, uiDesignError: ui.error, onUIDesignDraftChange: ui.changeDraft,
    }, ui.resetDraft),
    selectionExport: items => designExport(items, async (references, format) => {
      const documents = await Promise.all(references.map(reference => client!.getUIArtifact(projectId, reference)));

      return designExports!.exportUIArtifacts(documents, format, { loadAsset: designAssetLoader(projectId) });
    }),
    renderBlock: designBlocks({
      attachmentVersion: canvas.dataVersion,
      onIsAttached: design.hasUIArtifactAttached,
      onGetAttachedRevision: design.getAttachedUIArtifactRevision,
      onLoadRevisions: ui.loadArtifactRevisions,
      onAttach: async (artifact, viewport, workflowId, selectAfter) => {
        const itemId = await design.attachUIArtifact(artifact, viewport, workflowId, selectAfter);

        if (selectAfter) { canvas.fitSelected(); }

        return itemId;
      },
    }),
  };
}

type AttachmentActions = Pick<ComponentProps<NonNullable<typeof UIArtifactTaskCard>>,
  'attachmentVersion' | 'onIsAttached' | 'onGetAttachedRevision' | 'onLoadRevisions' | 'onAttach'>;

export function designBlocks(actions: AttachmentActions): RenderPluginBlock {
  return (block, { canvasReady, onSendSuggestedAction, suggestedActionsDisabled }) => {
    if (block.type === 'ui-workflow' && UIWorkflowTaskCard) {
      return <UIWorkflowTaskCard key={block.id} workflowId={block.workflowId}
        status={block.status} stage={block.stage} progress={block.progress} />;
    }
    if (block.type !== 'ui-artifact' || !UIArtifactTaskCard) { return null; }

    return <UIArtifactTaskCard key={block.id} {...actions} workflowId={block.workflowId}
      artifact={block.artifact} logicalViewport={block.logicalViewport} status={block.status}
      canvasReady={canvasReady} regenerateDisabled={suggestedActionsDisabled}
      onRegenerate={onSendSuggestedAction ? () => {
        const regeneration = uiArtifactRegeneration(block.artifact, block.logicalViewport, block.workflowId);

        return onSendSuggestedAction(regeneration.message, regeneration.task);
      } : undefined}
      onApplyQualityFindings={onSendSuggestedAction ? findings => {
        const revision = uiQualityRevision!(block.artifact, block.logicalViewport, block.workflowId, findings);

        return onSendSuggestedAction(revision.message, revision.task);
      } : undefined} />;
  };
}
