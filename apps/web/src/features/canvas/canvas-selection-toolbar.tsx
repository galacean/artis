/**
 * Group/marquee-selection toolbar: order actions as Structure → Typography → Layer → Download → Chat.
 * Determine button visibility and disabled states from selection categories.
 */
import { useMemo } from 'react';
import { AlignType, DistributeType } from '@galacean/artis';
import type { ItemSchema, Box2 } from '@galacean/artis';
import { translate as t, useLocale } from '../../shared/i18n/react';
import type { StaticTranslationKey } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { ToolbarButton } from '../../components/ui';
import { classifySelection, getGroupToolbarVisibility } from './canvas-selection-model';
import { SubToolMenu } from './canvas-sub-tool-menu';
import { CanvasLayersPanelToggleButton } from './canvas-layers-panel';

type CanvasSelectionToolbarProps = {
  locked: boolean;
  disabled: boolean;
  selectedIds: string[];
  selectedItemSchemas: ItemSchema[];
  selectionViewBox: Box2 | undefined;
  canvasBounds: DOMRect | undefined;
  onUngroup: () => void;
  onGroup: () => void;
  onDownload: () => void;
  onAlign: (type: AlignType) => void;
  onDistribute: (type: DistributeType) => void;
  onSmartLayout: () => void;
  onAddToChat: () => void;
  layersPanelSupported: boolean;
  layersPanelVisible: boolean;
  onToggleLayersPanel: () => void;
}

const ALIGN_CONFIG: { type: AlignType; icon: React.ReactNode; tooltipKey: StaticTranslationKey }[] = [
  { type: AlignType.LEFT, icon: <Icon name='align-left' />, tooltipKey: 'canvas:canvasSelectionToolbar.leftAligned' },
  { type: AlignType.HORIZONTAL_CENTER, icon: <Icon name='align-h-center' />, tooltipKey: 'canvas:canvasSelectionToolbar.horizontallyCentered' },
  { type: AlignType.RIGHT, icon: <Icon name='align-right' />, tooltipKey: 'canvas:canvasSelectionToolbar.rightAligned' },
  { type: AlignType.TOP, icon: <Icon name='align-top' />, tooltipKey: 'canvas:canvasSelectionToolbar.topAlignment' },
  { type: AlignType.VERTICAL_CENTER, icon: <Icon name='align-v-center' />, tooltipKey: 'canvas:canvasSelectionToolbar.verticallyCentered' },
  { type: AlignType.BOTTOM, icon: <Icon name='align-bottom' />, tooltipKey: 'canvas:canvasSelectionToolbar.bottomAlignment' },
];

const DISTRIBUTE_CONFIG: { type: DistributeType; icon: React.ReactNode; tooltipKey: StaticTranslationKey }[] = [
  { type: DistributeType.HORIZONTAL_SPACING, icon: <Icon name='dist-h-space' />, tooltipKey: 'canvas:canvasSelectionToolbar.horizontalDistribution' },
  { type: DistributeType.VERTICAL_SPACING, icon: <Icon name='dist-v-space' />, tooltipKey: 'canvas:canvasSelectionToolbar.verticalDistribution' },
];

export function CanvasSelectionToolbar (props: CanvasSelectionToolbarProps): React.JSX.Element | null {
  useLocale();
  const { locked, disabled, selectedIds, selectedItemSchemas, selectionViewBox, canvasBounds } = props;

  const visibility = useMemo(
    () => getGroupToolbarVisibility(classifySelection(selectedItemSchemas), selectedItemSchemas),
    [selectedItemSchemas],
  );

  const showStructure = visibility.group || visibility.ungroup;
  const showLayout = visibility.align || visibility.smartLayout;
  const showLayersPanel = visibility.layersPanel && props.layersPanelSupported;
  const showDownload = visibility.download;
  const showAddToChat = visibility.addToChat;

  if (disabled || locked || selectedIds.length === 0 || !selectionViewBox || !canvasBounds) {
    return null;
  }
  const hasSelectionActions = showStructure || showLayout || showLayersPanel
    || (selectedIds.length > 1 && (showDownload || showAddToChat));

  if (!hasSelectionActions) {
    return null;
  }

  const box = selectionViewBox;
  const canvasRect = canvasBounds;
  const toolbarWidth = Math.max(0, Math.min(380, canvasRect.width - 16));

  const screenCenterX = canvasRect.left + (box.min.x + box.max.x) / 2;
  const screenTopY = canvasRect.top + box.min.y;

  return (
    <div
      className='canvas-selection-toolbar'
      style={{ left: screenCenterX, top: screenTopY, maxWidth: toolbarWidth }}
      onPointerDown={e => {
        e.stopPropagation();
      }}
    >
      {visibility.group && (
        <ToolbarButton label={t('canvas:canvasContextMenu.createGroup')} onClick={props.onGroup}>
          <Icon name='group' />
        </ToolbarButton>
      )}
      {visibility.ungroup && (
        <ToolbarButton label={t('canvas:canvasContextMenu.ungrouping')} onClick={props.onUngroup}>
          <Icon name='ungroup' />
        </ToolbarButton>
      )}
      {visibility.align && (
        <>
          {showStructure && <span className='canvas-toolbar-separator' />}
          <SubToolMenu
            label={t('canvas:canvasSelectionToolbar.alignment')}
            trigger={<Icon name='align-left' />}
          >
            {ALIGN_CONFIG.map(({ type, icon, tooltipKey }) => (
              <ToolbarButton key={type} label={t(tooltipKey)} onClick={() => {
                props.onAlign(type);
              }}>
                {icon}
              </ToolbarButton>
            ))}
          </SubToolMenu>
          {visibility.distribute && (
            <SubToolMenu
              label={t('canvas:canvasSelectionToolbar.distribution')}
              disabled={visibility.distributeDisabled}
              trigger={<Icon name='dist-h-space' />}
            >
              {DISTRIBUTE_CONFIG.map(({ type, icon, tooltipKey }) => (
                <ToolbarButton
                  key={type}
                  label={t(tooltipKey)}
                  disabled={visibility.distributeDisabled}
                  onClick={() => {
                    props.onDistribute(type);
                  }}
                >
                  {icon}
                </ToolbarButton>
              ))}
            </SubToolMenu>
          )}
        </>
      )}
      {visibility.smartLayout && (
        <>
          {(showStructure || visibility.align) && <span className='canvas-toolbar-separator' />}
          <ToolbarButton label={t('canvas:artisCanvas.intelligentTypesetting')} onClick={props.onSmartLayout}>
            <Icon name='auto-layout' />
          </ToolbarButton>
        </>
      )}
      {showLayersPanel && (
        <>
          {(showStructure || showLayout) && <span className='canvas-toolbar-separator' />}
          <CanvasLayersPanelToggleButton visible={props.layersPanelVisible} onToggle={props.onToggleLayersPanel} />
        </>
      )}
      {showDownload && (
        <>
          {(showStructure || showLayout || showLayersPanel) && <span className='canvas-toolbar-separator' />}
          <ToolbarButton label={t('canvas:canvasElementToolbar.download')} onClick={props.onDownload}>
            <Icon name='download' />
          </ToolbarButton>
        </>
      )}
      {showAddToChat && (
        <>
          {(showStructure || showLayout || showLayersPanel || showDownload) && <span className='canvas-toolbar-separator' />}
          <ToolbarButton label={t('canvas:canvasElementToolbar.addToConversation')} onClick={props.onAddToChat}>
            <Icon name='add-chat' />
          </ToolbarButton>
        </>
      )}
    </div>
  );
}
