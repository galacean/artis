import { useId } from 'react';
import type { ReactNode } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import type { IconName } from '../../components/icon';
import { ScrubInput, ToolbarSelect } from '../../components/ui';
import { EXPORT_SIZE_PRESETS } from './canvas-export-model';
import type { useExportSize } from './use-export-size';

export function ExportSizeFields (props: {
  size: ReturnType<typeof useExportSize>;
  label: string;
  ariaPrefix: string;
  disabled: boolean;
  dismissSignal?: number;
}): React.JSX.Element {
  useLocale();
  const { size } = props;

  return (
    <div className='canvas-export-field'>
      <label className='canvas-export-field-label'>{props.label}</label>
      <div className='canvas-export-size-inputs'>
        <ScrubInput type='number' inputMode='numeric' aria-label={t('canvas:canvasExportFields.width', { value1: props.ariaPrefix })} placeholder={t('canvas:canvasExportFields.wide')} value={size.width} scrubMin={1} scrubFineStep={1} scrubPixelsPerStep={1} onScrub={size.onWidthChange}
          onChange={event => size.onWidthChange(event.target.value)} disabled={props.disabled} />
        <span className='canvas-export-size-hint'>×</span>
        <ScrubInput type='number' inputMode='numeric' aria-label={t('canvas:canvasExportFields.height', { value1: props.ariaPrefix })} placeholder={t('canvas:canvasExportFields.high')} value={size.height} scrubMin={1} scrubFineStep={1} scrubPixelsPerStep={1} onScrub={size.onHeightChange}
          onChange={event => size.onHeightChange(event.target.value)} disabled={props.disabled} />
        <ToolbarSelect className='canvas-export-size-preset' ariaLabel={t('canvas:canvasExportFields.sizePreset')} value={size.preset}
          options={EXPORT_SIZE_PRESETS.map(option => ({ ...option, label: option.value === 'custom' ? t('canvas:canvasExportModel.customized') : `${option.value}%` }))} onChange={size.onPresetChange} disabled={props.disabled} dismissSignal={props.dismissSignal} />
      </div>
    </div>
  );
}

export function ExportSection (props: { id: string; title: string; icon: IconName; className: string; children: ReactNode }): React.JSX.Element {
  useLocale();

  return (
    <section className={`canvas-export-section ${props.className}`} aria-labelledby={`${props.id}-title`}>
      <div className='canvas-export-section-heading'>
        <div className='canvas-export-section-icon'><Icon name={props.icon} /></div>
        <h3 id={`${props.id}-title`}>{props.title}</h3>
      </div>
      {props.children}
    </section>
  );
}

export function FormatOptions<T extends string> (props: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  optionTooltips?: Partial<Record<T, string>>;
}): React.JSX.Element {
  useLocale();
  const name = useId();

  return (
    <div className='canvas-export-field'>
      <label className='canvas-export-field-label'>{props.label}</label>
      <div className='canvas-export-format-options'>
        {props.options.map(format => (
          <label key={format} className={`canvas-export-format-option ${props.value === format ? 'is-active' : ''}`}
            data-tooltip={props.optionTooltips?.[format]} data-tooltip-pos={props.optionTooltips?.[format] ? 'top' : undefined}>
            <input type='radio' name={name} value={format} checked={props.value === format}
              onChange={() => props.onChange(format)} disabled={props.disabled} />
            <span>{format.toUpperCase()}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
