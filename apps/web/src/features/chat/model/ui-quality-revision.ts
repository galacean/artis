import { extensions } from '../../../shared/extensions';
import { translate } from '../../../shared/i18n';

export const QUALITY_RULE_KEYS = extensions?.components.QUALITY_RULE_KEYS;
export const uiQualityRevision = extensions?.components.uiQualityRevision.bind(undefined, translate);
