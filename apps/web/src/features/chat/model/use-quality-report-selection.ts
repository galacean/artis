import { useQualityReportSelection as useSelection } from '@galacean/artis-plugins/ui-design/components';
import { designMessages } from './design-messages';

export type { QualityReportSelectionState } from '@galacean/artis-plugins/ui-design/components';
export const useQualityReportSelection = useSelection.bind(undefined, designMessages);
