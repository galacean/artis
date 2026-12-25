/**
 * Artboard (Frame) floating toolbar: layout mode switch and width/height controls.
 * Toggle auto layout ⇄ free layout; allow width/height editing in free mode.
 */
import { useCallback, useEffect, useState } from 'react';
import { FrameLayoutMode } from '@galacean/artis';
import type { FrameItemSchema } from '@galacean/artis';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { CommitNumberInput, ToolbarButton } from '../../components/ui';

export type CanvasFrameToolbarProps = {
  schema: FrameItemSchema;
  onSetLayoutMode: (mode: 'auto' | 'free') => void;
  onUpdateProperty: (key: string, value: unknown) => void;
}

/** Artboard width/height input: commit only on blur or Enter to avoid an undo entry for every keystroke. */
function FrameSizeInput (props: {
  value: number;
  ariaLabel: string;
  onCommit: (value: number) => void;
}): React.JSX.Element {
  useLocale();
  const [draft, setDraft] = useState(props.value);

  useEffect(() => {
    setDraft(props.value);
  }, [props.value]);

  const commit = (raw: string): void => {
    const target = Number.parseFloat(raw);

    if (!Number.isFinite(target) || target < 1) {
      setDraft(props.value);

      return;
    }
    props.onCommit(target);
  };

  return (
    <CommitNumberInput
      className='canvas-frame-size-input'
      value={Number.isFinite(draft) ? draft : ''}
      min={1}
      scrubPixelsPerStep={1}
      aria-label={props.ariaLabel}
      onChange={value => {
        setDraft(Number.parseFloat(value));
      }}
      onCommit={commit}
    />
  );
}

export function CanvasFrameToolbar (props: CanvasFrameToolbarProps): React.JSX.Element {
  useLocale();
  const { schema, onSetLayoutMode, onUpdateProperty } = props;
  const property = schema.property;
  const layoutMode = property.layoutMode ?? FrameLayoutMode.FREE;
  const isAuto = layoutMode === FrameLayoutMode.AUTO;
  const width = Math.round(property.width);
  const height = Math.round(property.height);

  const toggleLayoutMode = useCallback((): void => {
    onSetLayoutMode(isAuto ? 'free' : 'auto');
  }, [isAuto, onSetLayoutMode]);

  const commitWidth = useCallback((value: number) => {
    onUpdateProperty('width', value);
  }, [onUpdateProperty]);
  const commitHeight = useCallback((value: number) => {
    onUpdateProperty('height', value);
  }, [onUpdateProperty]);

  return (
    <>
      <ToolbarButton
        label={isAuto ? t('canvas:canvasFrameToolbar.switchToFreeLayout') : t('canvas:canvasFrameToolbar.switchToAutomaticLayout')}
        tooltip={isAuto ? t('canvas:canvasFrameToolbar.automaticLayoutClickToSwitchToFree') : t('canvas:canvasFrameToolbar.freeLayoutClickToSwitchToAutomatic')}
        active={isAuto}
        aria-pressed={isAuto}
        onClick={toggleLayoutMode}
      >
        <Icon name={isAuto ? 'frame-auto-layout' : 'frame-free-layout'} size={16} stroke={1.8} />
      </ToolbarButton>

      <span className='canvas-text-sep' />

      <div className='canvas-frame-size-wrap' onPointerDown={e => {
        e.stopPropagation();
      }}>
        <FrameSizeInput value={width} ariaLabel={t('canvas:canvasFrameToolbar.drawingBoardWidth')} onCommit={commitWidth} />
        <span className='canvas-frame-size-x' aria-hidden>x</span>
        <FrameSizeInput value={height} ariaLabel={t('canvas:canvasFrameToolbar.drawingBoardHeight')} onCommit={commitHeight} />
      </div>

    </>
  );
}
