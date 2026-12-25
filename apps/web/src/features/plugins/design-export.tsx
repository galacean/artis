import { ArtisItemType } from '@galacean/artis';
import type { ItemSchema } from '@galacean/artis';
import type { UIArtifactRef } from '@galacean/artis-plugins/ui-design/protocol';
import { translate as t } from '../../shared/i18n';
import { isUIDesignCardReference, isUIDesignCardSchema, UI_DESIGN_EXTENSION_KEY, UI_HTML_CARD_TYPE } from '../canvas/ui-design-card';
import { ExportSection, FormatOptions } from '../canvas/canvas-export-fields';
import type { SelectionExport } from '../canvas/canvas-export-dialog';

export type ExportDesign = (references: UIArtifactRef[], format: 'html' | 'zip') => Promise<{ fileName: string; blob: Blob }[]>;

export function designExport(schemas: ItemSchema[], download: ExportDesign): SelectionExport {
  const uiArtifactCount = schemas.filter(isUIDesignCardSchema).length;
  const uiHTMLArtifacts = schemas.flatMap((schema, index) => {
    if (schema.type !== ArtisItemType.CARD || schema.property.cardType !== UI_HTML_CARD_TYPE) {
      return [];
    }
    const reference = (UI_DESIGN_EXTENSION_KEY ? schema.extension?.[UI_DESIGN_EXTENSION_KEY] : undefined);

    if (!isUIDesignCardReference(reference) || reference.kind !== 'html' || reference.draftWorkflowId) {
      return [];
    }

    return [{
      key: schema.id ?? `${reference.artifactRef.id}-${index}`,
      title: schema.name || reference.title || t('canvas:canvasExportDialog.uiPrototype', { value1: index + 1 }),
      reference: reference.artifactRef,
    }];
  });

  return {
    matches: isUIDesignCardSchema,
    count: uiHTMLArtifacts.length,
    summary: uiHTMLArtifacts.length + ' ' + t('canvas:canvasExportDialog.htmlPrototypes'),
    initialFormat: 'html',
    run: format => download(uiHTMLArtifacts.map(artifact => artifact.reference), format === 'zip' ? 'zip' : 'html'),
    controls: (format, onChange, isExporting) => (
      <ExportSection id='canvas-export-ui' title={t('canvas:canvasExportDialog.htmlPrototype')} icon='code' className='canvas-export-ui-section'>
        <div className='canvas-export-ui-layout'>
          <FormatOptions
            label={t('canvas:canvasExportDialog.fileFormat')}
            options={['html', 'zip'] as const}
            value={format === 'zip' ? 'zip' : 'html'}
            onChange={onChange}
            disabled={isExporting}
            optionTooltips={{
              html: t('canvas:canvasExportDialog.downloadSeparately'),
              zip: t('canvas:canvasExportDialog.packageDownload'),
            }}
          />
          <div className='canvas-export-ui-artifacts' aria-label={t('canvas:canvasExportDialog.selectedHtmlPrototype')}>
            <span className='canvas-export-field-label'>{t('canvas:canvasExportDialog.selectedPrototype')}</span>
            {uiHTMLArtifacts.map(({ key, title, reference }) => (
              <div className='canvas-export-ui-artifact' key={key}>
                <span className='canvas-export-ui-artifact-title' title={title}>{title}</span>
                <small>r{reference.revision}</small>
              </div>
            ))}
          </div>
        </div>
      </ExportSection>
    ),
    notice: uiArtifactCount > uiHTMLArtifacts.length && <p className='canvas-export-message' role='status'>
      {t('canvas:canvasExportDialog.designSpecsOrUnfinishedUiArtifactsHave', { value1: uiArtifactCount - uiHTMLArtifacts.length })}
    </p>,
  };
}
