import { extensions } from '../../shared/extensions';
import { usePlugin } from '../../shared/plugins';
import { Icon } from '../../components/icon';
import { RegenerateAssetButton } from './regenerate-asset-button';
import { UIQualityReport } from './ui-quality-report';
import { designMessages } from './model/design-messages';

const cards = UIQualityReport && extensions?.components.createDesignCardsUI({
  ...designMessages, Icon, usePlugin, RegenerateAssetButton, UIQualityReport,
});

export const UIWorkflowTaskCard = cards?.UIWorkflowTaskCard;
export const UIArtifactTaskCard = cards?.UIArtifactTaskCard;
