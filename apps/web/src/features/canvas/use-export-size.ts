import { useState } from 'react';
import { EXPORT_SIZE_PRESETS } from './canvas-export-model';
import type { ExportNaturalSize, ExportSizeSetting } from './canvas-export-model';

export function useExportSize (natural: ExportNaturalSize) {
  const [preset, setPreset] = useState<typeof EXPORT_SIZE_PRESETS[number]['value']>('100');
  const [custom, setCustom] = useState({ width: '', height: '' });
  const scale = EXPORT_SIZE_PRESETS.find(option => option.value === preset)?.scale ?? 1;
  const width = preset === 'custom' ? custom.width : natural.width ? String(Math.max(1, Math.round(natural.width * scale))) : '';
  const height = preset === 'custom' ? custom.height : natural.height ? String(Math.max(1, Math.round(natural.height * scale))) : '';
  const setting: ExportSizeSetting = preset === '100'
    ? { mode: 'original' }
    : preset === 'custom'
      ? { mode: 'custom', width: width.trim() ? Number(width) : undefined, height: height.trim() ? Number(height) : undefined }
      : { mode: 'scale', scale };

  const changeDimension = (dimension: 'width' | 'height', raw: string): void => {
    const value = Number(raw);
    const next = { width, height, [dimension]: raw };

    if (Number.isFinite(value) && value > 0 && natural.width && natural.height) {
      if (dimension === 'width') {
        next.height = String(Math.max(1, Math.round(value * natural.height / natural.width)));
      } else {
        next.width = String(Math.max(1, Math.round(value * natural.width / natural.height)));
      }
    }
    setCustom(next);
    setPreset('custom');
  };

  return {
    width,
    height,
    preset,
    setting,
    onWidthChange: (value: string) => changeDimension('width', value),
    onHeightChange: (value: string) => changeDimension('height', value),
    onPresetChange: (value: string) => {
      const option = EXPORT_SIZE_PRESETS.find(item => item.value === value);

      if (option) {
        if (option.value === 'custom') {
          setCustom({ width, height });
        }
        setPreset(option.value);
      }
    },
  };
}
