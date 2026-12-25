import type { HtmlQualityRuleId } from '../protocol.js';

export type StaticTranslationKey =
  | `chat:quality.${HtmlQualityRuleId}`
  | 'canvas:uiDesignCard.designSpecification'
  | 'chat:chatComposer.interactivePrototype'
  | 'chat:chatComposer.visualDraft'
  | 'chat:conversationMenu.canceled'
  | 'chat:conversationMenu.completed'
  | 'chat:conversationMenu.failure'
  | 'chat:conversationMenu.inProgress'
  | 'chat:providerProfilesPanel.version'
  | 'chat:quality.apply'
  | 'chat:quality.applyFailed'
  | 'chat:quality.none'
  | 'chat:quality.revisionHint'
  | 'chat:quality.scope'
  | 'chat:quality.selectAll'
  | 'chat:quality.submitted'
  | 'chat:quality.submittedHint'
  | 'chat:quality.submitting'
  | 'chat:quality.title'
  | 'chat:uiWorkflowCard.addToCanvas'
  | 'chat:uiWorkflowCard.addedToCanvas'
  | 'chat:uiWorkflowCard.alreadyGeneratedWaitingToBeMounted'
  | 'chat:uiWorkflowCard.canvasHasBeenSwitchedToOtherVersions'
  | 'chat:uiWorkflowCard.canvasLoading'
  | 'chat:uiWorkflowCard.currentStage'
  | 'chat:uiWorkflowCard.failedToAddToCanvasTryAgain'
  | 'chat:uiWorkflowCard.generateSuccessfullyAddFailed'
  | 'chat:uiWorkflowCard.historicalVersion'
  | 'chat:uiWorkflowCard.noHistoricalVersionYet'
  | 'chat:uiWorkflowCard.positioningProducts'
  | 'chat:uiWorkflowCard.productVersionListDoesNotMatchCurrent'
  | 'chat:uiWorkflowCard.readingVersion'
  | 'chat:uiWorkflowCard.retryAddingToCanvas'
  | 'chat:uiWorkflowCard.stageProgress'
  | 'chat:uiWorkflowCard.suspended'
  | 'chat:uiWorkflowCard.switchCanvasToThisVersion'
  | 'chat:uiWorkflowCard.uiDesignProduct'
  | 'chat:uiWorkflowCard.uiDesignTask'
  | 'chat:uiWorkflowCard.unableToReadProductStatusInCanvas'
  | 'chat:uiWorkflowCard.unableToReadProductVersion'
  | 'chat:uiWorkflowCard.updatingCanvasPositioningProduct'
  | 'chat:uiWorkflowModel.combingRequirements'
  | 'chat:uiWorkflowModel.generatePrototype'
  | 'chat:uiWorkflowModel.generateVisualDraft'
  | 'chat:uiWorkflowModel.organizeAndPublishPrototypes'
  | 'chat:uiWorkflowModel.organizeDesignSpecifications'
  | 'chat:uiWorkflowModel.planningPage'
  | 'chat:uiWorkflowModel.planningVisualDraft';

export interface Translate {
  (key: StaticTranslationKey): string;
  (key: 'chat:quality.count' | 'chat:quality.selected' | 'chat:uiWorkflowCard.historicalVersionCurrentVersion' | 'chat:uiWorkflowCard.processStageProgress', values: { value1: number }): string;
  (key: 'chat:quality.revisionRequest', values: { title: string; revision: number }): string;
}

export type MessageHost = {
  t: Translate;
  useLocale(): unknown;
  useDisplayMessage(): [string | undefined, (message: Error | undefined) => void];
  LocalizedError: new (key: StaticTranslationKey) => Error;
};
