/**
 * Live preview for rich-text advanced settings: a presentation-only component driven by the domain model.
 */
import { translate as t } from '../../../shared/i18n/react';
import type { RichTextPreviewModel } from './rich-text-settings-model';

const PREVIEW_SAMPLE_TEXT = 'Make room for 24 bright ideas and a little magic.';

export type RichTextPreviewProps = {
  model: RichTextPreviewModel;
  mixedLabel: string;
};

export function RichTextPreview ({ model, mixedLabel }: RichTextPreviewProps): React.JSX.Element {
  return (
    <div className='canvas-rich-text-preview' style={{ justifyContent: model.justifyContent }}>
      {!model.active ? (
        <span className='canvas-rich-text-preview-placeholder'>{t('canvas:canvasRichText.preview')}</span>
      ) : (
        <>
          {model.isMixed && <span className='canvas-rich-text-preview-mixed'>{mixedLabel}</span>}
          <div className={model.layoutClassName ? `canvas-rich-text-preview-layout ${model.layoutClassName}` : 'canvas-rich-text-preview-text'}>
            <span className='canvas-rich-text-preview-sample' style={model.sampleStyle}>{PREVIEW_SAMPLE_TEXT}</span>
          </div>
        </>
      )}
    </div>
  );
}
