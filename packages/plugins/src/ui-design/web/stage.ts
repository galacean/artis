import type { StaticTranslationKey, Translate } from './messages.js';

const UI_WORKFLOW_STAGE_KEYS: Record<string, StaticTranslationKey> = {
  resolve_request: 'chat:uiWorkflowModel.combingRequirements',
  plan_page: 'chat:uiWorkflowModel.planningPage',
  define_design_system: 'chat:uiWorkflowModel.organizeDesignSpecifications',
  define_image_prompt: 'chat:uiWorkflowModel.planningVisualDraft',
  write_html_chunk: 'chat:uiWorkflowModel.generatePrototype',
  complete_html: 'chat:uiWorkflowModel.organizeAndPublishPrototypes',
  waiting_media: 'chat:uiWorkflowModel.generateVisualDraft',
  completed: 'chat:conversationMenu.completed',
  failed: 'chat:conversationMenu.failure',
  canceled: 'chat:conversationMenu.canceled',
};

/** Get the localized text corresponding to the current design workflow stage. */
export function workflowStageLabel (stage: string, t: Translate): string {
  const key = UI_WORKFLOW_STAGE_KEYS[stage];

  return key ? t(key) : stage;
}
