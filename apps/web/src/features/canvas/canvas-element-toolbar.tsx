/**
 * Single-item floating toolbar: follows the selection, ordering actions as Edit → Layer/Info → Download → Chat.
 * Anchor at the top center of the merged selection box, then center and raise with translate(-50%, -150%)
 * to remain directly above the item.
 */
import { isEditableDocumentSource, describeDocument } from '@galacean/artis-app-protocol';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ItemSchema, Box2, RichTextOptions } from '@galacean/artis';
import { ArtisItemType } from '@galacean/artis';
import type { MediaModelDescriptor } from '@galacean/artis-app-protocol';
import { packageResource } from '../code-workspace/use-package-cards';
import { PackageAction } from '../code-workspace/plugin-package-card';
import { workspaceDocumentRegistry } from '../code-workspace/document-open-with';
import { useCanvasActions } from './canvas-actions';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { ToolbarButton } from '../../components/ui';
import { classifySelection, getElementToolbarVisibility } from './canvas-selection-model';
import { CanvasElementInfoPanel } from './canvas-element-info-panel';
import { projectFile } from '../../shared/project-file';
import { projectExportURL } from '../../shared/project-asset';
import { CanvasTextToolbar } from './canvas-text-toolbar';
import { CanvasFrameToolbar } from './canvas-frame-toolbar';
import { CanvasLayersPanelToggleButton } from './canvas-layers-panel';
import { CanvasImageCropToolbar } from './canvas-image-crop-toolbar';
import type { CropBox } from './canvas-image-crop-model';
import { CanvasImageExpandToolbar } from './canvas-image-expand-toolbar';
import type { ExpandBox, ImageSize } from './canvas-image-expand-model';
import type { ImageExpandProgress } from './canvas-image-expand-controller';
import { SubToolMenu } from './canvas-sub-tool-menu';
import { CardViewerMenu } from './card-viewer-menu';

type CanvasElementToolbarProps = {
  projectId?: string;
  conversationId?: string;
  onManagePlugins?: () => void;
  locked: boolean;
  disabled: boolean;
  selectedIds: string[];
  selectedItemSchemas: ItemSchema[];
  richTextRuns?: RichTextOptions[];
  hasRichTextSelection?: boolean;
  richTextUnderlineFollowsFont?: boolean;
  selectionViewBox: Box2 | undefined;
  canvasBounds: DOMRect | undefined;
  cropBox: CropBox | undefined;
  cropActive: boolean;
  expandBox: ExpandBox | undefined;
  expandActive: boolean;
  expandModels: MediaModelDescriptor[];
  expandModelsReady: boolean;
  expandUnavailableMessage?: string;
  expandStatus: 'idle' | 'preparing' | 'running' | 'success' | 'error' | 'cancelled';
  expandMessage?: string;
  expandProgress?: ImageExpandProgress;
  expandRetryAvailable: boolean;
  onStartCrop: (itemId: string) => void;
  onCancelCrop: () => void;
  onConfigureCrop: (box: CropBox, locked: boolean) => void;
  onApplyCrop: (itemId: string) => void;
  onStartExpand: (itemId: string) => void;
  onCancelExpand: () => void;
  onRetryExpandImport: () => void;
  onConfigureExpand: (box: ExpandBox, locked: boolean) => void;
  onApplyExpand: (itemId: string, prompt: string) => void;
  onDownload: () => void;
  onAddToChat: () => void;
  layersPanelSupported: boolean;
  layersPanelVisible: boolean;
  onToggleLayersPanel: () => void;

  /** Dispatch the item.setFontFamily command. */
  onSetFontFamily: (itemId: string, fontFamily: string, fontURL?: string) => void;

  /** Batch-update text properties through item.updateProperty. */
  onUpdateTextProperty: (itemId: string, property: Record<string, unknown>) => void;

  /** Text-only download action: capture the current text item and trigger a browser download. */
  onTextDownload: (itemId: string) => void;

  /** Switch artboard layout mode through `frame.layoutMode`. */
  onSetFrameLayoutMode: (itemId: string, mode: 'auto' | 'free') => void;

  /** Update general item properties through `item.updateProperty`. */
  onUpdateItemProperty: (itemId: string, property: Record<string, unknown>) => void;
}

const subscribeEditors = (listener: () => void) => workspaceDocumentRegistry.subscribe(listener);

export function CanvasElementToolbar (props: CanvasElementToolbarProps): React.JSX.Element | null {
  useLocale();
  useSyncExternalStore(subscribeEditors, () => workspaceDocumentRegistry.revision);
  const [infoOpen, setInfoOpen] = useState(false);
  const actions = useCanvasActions(props.projectId, props.selectedItemSchemas.length === 1 ? props.selectedItemSchemas[0] : undefined, 'toolbar');
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (props.locked) {
      setInfoOpen(false);
    }
  }, [props.locked]);

  if (props.disabled || props.locked || props.selectedIds.length !== 1 || !props.selectionViewBox || !props.canvasBounds) {
    return null;
  }

  const schema = props.selectedItemSchemas[0];

  // Player selection can briefly outlive its Artis schema while an async
  // resource is disposed. Keep the toolbar inert until the next sync tick.
  if (!schema) {
    return null;
  }
  const category = classifySelection(props.selectedItemSchemas);

  if (category === 'single-group') {
    return null;
  }
  const visibility = getElementToolbarVisibility(category, schema);
  const box = props.selectionViewBox;
  const canvasRect = props.canvasBounds;

  const screenCenterX = canvasRect.left + (box.min.x + box.max.x) / 2;
  const screenTopY = canvasRect.top + box.min.y;
  const workspaceCard = schema.type === ArtisItemType.CARD && ['artis.workspace', 'artis.document'].includes(schema.property.cardType ?? '');

  const textItemId = props.selectedIds[0];
  const isImage = schema.type === ArtisItemType.SPRITE;
  const imageWidth = isImage ? schema.property.width : undefined;
  const imageHeight = isImage ? schema.property.height : undefined;
  const canCrop = isImage && typeof imageWidth === 'number' && imageWidth > 0
    && typeof imageHeight === 'number' && imageHeight > 0
    && typeof schema.property.image === 'string' && schema.property.image.length > 0;
  const canExpand = canCrop;

  if (canExpand && props.expandActive && props.expandBox) {
    const image: ImageSize = { width: imageWidth, height: imageHeight };
    const expandTop = Math.max(screenTopY, canvasRect.top + 55);

    return (
      <div
        className='canvas-element-toolbar is-expanding'
        style={{ left: screenCenterX, top: expandTop }}
        onPointerDown={e => {
          e.stopPropagation();
        }}
      >
        <CanvasImageExpandToolbar
          box={props.expandBox}
          image={image}
          models={props.expandModels}
          modelsReady={props.expandModelsReady}
          unavailableMessage={props.expandUnavailableMessage}
          status={props.expandStatus}
          message={props.expandMessage}
          progress={props.expandProgress}
          retryAvailable={props.expandRetryAvailable}
          onConfigure={props.onConfigureExpand}
          onCancel={props.onCancelExpand}
          onRetryImport={props.onRetryExpandImport}
          onApply={prompt => {
            props.onApplyExpand(textItemId, prompt);
          }}
        />
      </div>
    );
  }
  if (canCrop && props.cropActive && props.cropBox) {
    const image = { width: imageWidth, height: imageHeight };
    const cropTop = Math.max(screenTopY, canvasRect.top + 55);

    return (
      <div
        className='canvas-element-toolbar is-cropping'
        style={{ left: screenCenterX, top: cropTop }}
        onPointerDown={e => {
          e.stopPropagation();
        }}
      >
        <CanvasImageCropToolbar
          box={props.cropBox}
          image={image}
          onConfigure={props.onConfigureCrop}
          onCancel={props.onCancelCrop}
          onApply={() => {
            props.onApplyCrop(textItemId);
          }}
        />
      </div>
    );
  }
  const hasEditorControls = visibility.textControls || visibility.frameControls;
  const showLayersPanel = visibility.layersPanel && props.layersPanelSupported;
  const work = schema.extension?.artisWorkspace as { workId?: string; sourceRoot?: string; resources?: { path: string }[] } | undefined;
  const showInfoButton = visibility.info || Boolean(work?.workId);
  const documentInfo = workspaceCard ? describeDocument(schema) : undefined;
  const packageFile = packageResource(documentInfo);
  const canEditFile = !packageFile && work?.workId && !work.sourceRoot && documentInfo && (workspaceDocumentRegistry.editor(documentInfo)
    || documentInfo.files.some(file => isEditableDocumentSource(file.path)));
  const showDownload = visibility.download || actions.exports.length > 0;
  const showAddToChat = visibility.addToChat;
  const file = projectFile(schema);
  const download = file && props.projectId ? () => {
    const url = projectExportURL(props.projectId!, file.path, file.fileName);

    if (url) {
      const link = document.createElement('a');

      link.href = url; link.download = file.fileName; link.rel = 'noreferrer'; link.click();
    }
  } : schema.type === ArtisItemType.TEXT && visibility.textControls
    ? () => {
      props.onTextDownload(textItemId);
    }
    : props.onDownload;

  return (
    <>
      <div
        ref={toolbarRef}
        className='canvas-element-toolbar'
        style={{ left: screenCenterX, top: workspaceCard ? Math.max(screenTopY, canvasRect.top + 55) : screenTopY }}
        onPointerDown={e => {
          e.stopPropagation();
        }}
      >
        {packageFile ? <PackageAction key={packageFile.hash} resource={packageFile} toolbar /> : workspaceCard && props.projectId && <CardViewerMenu key={textItemId} projectId={props.projectId}
          itemId={textItemId} metadata={schema.extension?.artisWorkspace ?? schema.extension?.artisFile} onManage={props.onManagePlugins} />}
        {canEditFile && <ToolbarButton label={t('app:documentEditor.title')} onClick={() => window.dispatchEvent(new CustomEvent('artis:edit-work', { detail: schema }))}><Icon name='edit' /></ToolbarButton>}
        {canCrop && (
          <ToolbarButton
            label={t('canvas:canvasElementToolbar.cropPicture')}
            tooltip={t('canvas:canvasElementToolbar.cutting')}
            onClick={() => {
              props.onStartCrop(textItemId);
            }}
          >
            <Icon name='crop' />
          </ToolbarButton>
        )}
        {canExpand && (() => {
          const expandAvailable = props.expandModelsReady && props.expandModels.length > 0;
          const expandTooltip = !props.expandModelsReady ? t('canvas:canvasElementToolbar.readingMediaConfiguration') : expandAvailable ? t('canvas:canvasElementToolbar.expandImage') : props.expandUnavailableMessage ?? t('canvas:canvasElementToolbar.expandImageConfigureInpaintModel');

          return (
            <span className='ui-toolbar-button-tooltip' data-tooltip={expandTooltip} aria-label={expandTooltip}>
              <ToolbarButton
                label={t('canvas:canvasElementToolbar.expandedPicture')}
                tooltip=''
                disabled={!expandAvailable}
                onClick={() => {
                  props.onStartExpand(textItemId);
                }}
              >
                <Icon name='image-expand' />
              </ToolbarButton>
            </span>
          );
        })()}
        {visibility.textControls && (schema.type === ArtisItemType.TEXT || schema.type === ArtisItemType.RICH_TEXT) && (
          <CanvasTextToolbar
            key={textItemId}
            schema={schema}
            richTextRuns={props.richTextRuns}
            hasRichTextSelection={props.hasRichTextSelection}
            richTextUnderlineFollowsFont={props.richTextUnderlineFollowsFont}
            onSetFontFamily={(family, url) => {
              props.onSetFontFamily(textItemId, family, url);
            }}
            onUpdateProperty={(key, value) => {
              props.onUpdateTextProperty(textItemId, { [key]: value });
            }}
          />
        )}
        {visibility.frameControls && schema.type === ArtisItemType.FRAME && (
          <CanvasFrameToolbar
            schema={schema}
            onSetLayoutMode={mode => {
              props.onSetFrameLayoutMode(textItemId, mode);
            }}
            onUpdateProperty={(key, value) => {
              props.onUpdateItemProperty(textItemId, { [key]: value });
            }}
          />
        )}
        {(hasEditorControls || canCrop) && (showLayersPanel || showInfoButton) && (
          <span className='canvas-toolbar-separator' />
        )}
        {showLayersPanel && (
          <CanvasLayersPanelToggleButton visible={props.layersPanelVisible} onToggle={props.onToggleLayersPanel} />
        )}
        {showLayersPanel && showInfoButton && (
          <span className='canvas-toolbar-separator' />
        )}
        {showInfoButton && (
          <ToolbarButton
            label={work?.workId ? t('app:workSync.info') : t('canvas:canvasElementInfoPanel.generateInformation')}
            active={infoOpen}
            onClick={() => {
              setInfoOpen(v => !v);
            }}
          >
            <Icon name='info' />
          </ToolbarButton>
        )}
        {actions.direct.map(action => <ToolbarButton key={action.id} label={action.label} disabled={!!actions.busy}
          onClick={() => { void actions.run(action); }}><Icon name={action.icon} /></ToolbarButton>)}
        {actions.error && <small className='canvas-action-error' role='alert'>{actions.error}</small>}
        {showDownload && (
          <>
            {(hasEditorControls || canCrop || showLayersPanel || showInfoButton) && <span className='canvas-toolbar-separator' />}
            {actions.exports.length > 0
              ? <SubToolMenu trigger={<Icon name='export' />} label={t('canvas:canvasContextMenu.export')} placement='top' openMode='click' disabled={!!actions.busy}>
                <div className='canvas-action-options'>
                  {actions.exports.map(action => <button type='button' role='menuitem' className='canvas-action-option' key={action.id}
                    disabled={!!actions.busy} onClick={() => { void actions.run(action); }}>
                    {action.label}{actions.busy === action.id ? '…' : ''}
                  </button>)}
                </div>
              </SubToolMenu>
              : <ToolbarButton label={t('canvas:canvasElementToolbar.download')} onClick={download}>
                <Icon name='download' />
              </ToolbarButton>}
          </>
        )}
        {showAddToChat && (
          <>
            {(hasEditorControls || canCrop || showLayersPanel || showInfoButton || showDownload) && <span className='canvas-toolbar-separator' />}
            <ToolbarButton
              label={t('canvas:canvasElementToolbar.addToConversation')}
              onClick={props.onAddToChat}
            >
              <Icon name='add-chat' />
            </ToolbarButton>
          </>
        )}
      </div>
      {infoOpen && showInfoButton && (
        <CanvasElementInfoPanel
          anchorRef={toolbarRef}
          style={{ left: Math.max(8, Math.min(screenCenterX - 140, window.innerWidth - 288)), top: Math.max(8, Math.min(Math.max(screenTopY, canvasRect.top + 55) + 12, window.innerHeight - 368)) }}
          projectId={props.projectId}
          conversationId={props.conversationId}
          schema={schema}
          onClose={() => {
            setInfoOpen(false);
          }}
        />
      )}
    </>
  );
}
