import { extensions } from '../../shared/extensions';
import { translate as t, getLocale } from '../../shared/i18n';
import { projectAssetURL } from '../../shared/project-asset';
import { appPath } from '../../shared/app-path';

export type { UIArtifactExportFormat, UIDesignCardReference, ResolvedUIArtifactDocument, UIDesignCardDocumentState } from '@galacean/artis-plugins/ui-design/web';

export const cards = extensions?.design.createDesignCards({ t, getLocale, appPath, projectAssetURL });
export const UI_DESIGN_EXTENSION_KEY = extensions?.design.UI_DESIGN_EXTENSION_KEY;
export const UI_HTML_CARD_TYPE = extensions?.design.UI_HTML_CARD_TYPE;
export const UI_DESIGN_SYSTEM_CARD_TYPE = extensions?.design.UI_DESIGN_SYSTEM_CARD_TYPE;

export function isUIDesignCardSchema(item: import('@galacean/artis').ItemSchema) {
  return cards?.isUIDesignCardSchema(item) ?? false;
}

export function isUIDesignCardReference(value: unknown): value is import('@galacean/artis-plugins/ui-design/web').UIDesignCardReference {
  return cards?.isUIDesignCardReference(value) ?? false;
}
