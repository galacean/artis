import { extensions } from '../../shared/extensions';
import { translate as t, LocalizedError } from '../../shared/i18n';
import { cards } from '../canvas/ui-design-card';

export type {
  UIArtifactExportResult,
  UIArtifactExportOptions,
  UIArtifactExportFormat,
} from '@galacean/artis-plugins/ui-design/web';

export const designExports = cards && extensions?.design.createDesignExports({ t, LocalizedError, secureUIArtifactHTML: cards.secureUIArtifactHTML });
