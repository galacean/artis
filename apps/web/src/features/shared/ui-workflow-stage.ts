import { extensions } from '../../shared/extensions';
import type { Translate } from '../../shared/i18n';

export function workflowStageLabel(stage: string, t: Translate) {
  return extensions?.components.workflowStageLabel(stage, t) ?? stage;
}
