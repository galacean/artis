/**
 * Canvas tools overlay: combines the left toolbar, context menu, single-item floating toolbar, and group/multi-selection toolbar.
 * Rendered by ArtisCanvas outside the canvas surface; bridge state drives all interactions.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { OfficialStateId } from '@galacean/artis';
import type { ItemSchema, AlignType, DistributeType } from '@galacean/artis';
import type { ArtisCanvasBridgeState } from './use-artis-canvas-bridge';
import { CanvasLeftToolbar } from './canvas-left-toolbar';
import { CanvasContextMenu } from './canvas-context-menu';
import type { ContextMenuAction } from './canvas-context-menu';
import { CanvasElementToolbar } from './canvas-element-toolbar';
import { CanvasSelectionToolbar } from './canvas-selection-toolbar';
import { CanvasLayersPanel } from './canvas-layers-panel';
import { CanvasUploadDialog } from './canvas-upload-dialog';
import { ProjectFilesDialog } from './project-files-dialog';
import { clearClipboard, copyToClipboard, isEditableTarget } from './canvas-clipboard';
import { pasteToCanvas } from './canvas-paste';
import { classifySelection, resolveContextSelectionAction, shouldKeepContextSelection, supportsCanvasLayersPanel } from './canvas-selection-model';
import { triggerDownload } from './canvas-export-service';
import { useCanvasEscapeVersion } from './canvas-escape-manager';
import { useAnnotations } from '../annotations/session';

type MenuPosition = { x: number; y: number } | null

type ContextMenuSelection = {
  selectedIds: string[];
  selectedItemSchemas: ItemSchema[];
}

type ContextMenuEvent = {
  x: number;
  y: number;
  timestamp: number;
}

export type CanvasToolsOverlayProps = {
  projectId?: string;
  conversationId?: string;
  onManagePlugins?: () => void;
  bridge: ArtisCanvasBridgeState;
  locked: boolean;
  onExport: () => void;
  onAddToChat: (ids: string[], schemas: ItemSchema[]) => void;
}

export function CanvasToolsOverlay (props: CanvasToolsOverlayProps): React.JSX.Element {
  const { bridge, locked } = props;
  const escapeVersion = useCanvasEscapeVersion();
  const [menuPos, setMenuPos] = useState<MenuPosition>(null);
  const [menuSelection, setMenuSelection] = useState<ContextMenuSelection | null>(null);
  const [canvasBounds, setCanvasBounds] = useState<DOMRect | undefined>(undefined);
  const annotations = useAnnotations();
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [hiddenLayersPanelIds, setHiddenLayersPanelIds] = useState<Set<string>>(() => new Set());
  const canvasRef = bridge.canvasRef;
  const keepMenuOnSelectionRef = useRef(false);
  const lastContextMenuEventRef = useRef<ContextMenuEvent | null>(null);

  useEffect(() => {
    keepMenuOnSelectionRef.current = false;
    lastContextMenuEventRef.current = null;
    setMenuPos(null);
    setMenuSelection(null);
  }, [escapeVersion]);

  useEffect(() => () => {
    clearClipboard();
  }, []);

  useEffect(() => {
    if (locked) {
      setUploadDialogOpen(false);
    }
  }, [locked]);

  // Update canvas bounds on resize/transform/selection changes
  useEffect(() => {
    const updateBounds = (): void => {
      if (canvasRef.current) {
        setCanvasBounds(canvasRef.current.getBoundingClientRect());
      }
    };

    updateBounds();
    window.addEventListener('resize', updateBounds);

    return () => {
      window.removeEventListener('resize', updateBounds);
    };
  }, [canvasRef]);

  useEffect(() => {
    if (canvasRef.current) {
      setCanvasBounds(canvasRef.current.getBoundingClientRect());
    }
  }, [bridge.selectedIds, bridge.zoom, bridge.viewTranslation]);

  // Context menu handler
  const handleContextMenu = useCallback((e: MouseEvent): void => {
    if (locked) {
      e.preventDefault();
      e.stopImmediatePropagation();

      return;
    }
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    const now = Date.now();
    const previousEvent = lastContextMenuEventRef.current;

    if (previousEvent?.x === e.clientX && previousEvent.y === e.clientY && now - previousEvent.timestamp < 250) {
      return;
    }
    lastContextMenuEventRef.current = { x: e.clientX, y: e.clientY, timestamp: now };
    const rect = canvasRef.current?.getBoundingClientRect();

    if (!rect) {
      return;
    }
    const x = e.clientX;
    const y = e.clientY;
    // Hit test
    const surfaceX = e.clientX - rect.left;
    const surfaceY = e.clientY - rect.top;
    const hitIds = bridge.hitTest(surfaceX, surfaceY);
    const selectionBox = bridge.selectionViewBox;
    // Empty space within selection bounds still belongs to the selection context and must not clear a marquee selection.
    // Avoid schema-type dependencies so staggered selection ID and schema synchronization cannot clear the selection accidentally.
    const keepSelectedElement = shouldKeepContextSelection(
      bridge.selectedIds,
      surfaceX,
      surfaceY,
      selectionBox,
    );
    const selectionAction = resolveContextSelectionAction(
      hitIds,
      bridge.selectedIds,
      keepSelectedElement,
    );

    if (selectionAction.type === 'keep' && keepSelectedElement) {
      keepMenuOnSelectionRef.current = true;
      setMenuSelection({
        selectedIds: [...bridge.selectedIds],
        selectedItemSchemas: [...bridge.selectedItemSchemas],
      });
    } else if (selectionAction.type === 'select') {
      keepMenuOnSelectionRef.current = true;
      setMenuSelection(null);
      bridge.setSelection([selectionAction.itemId]);
    } else if (selectionAction.type === 'clear') {
      keepMenuOnSelectionRef.current = true;
      setMenuSelection(null);
      bridge.setSelection([]);
    } else {
      keepMenuOnSelectionRef.current = false;
      setMenuSelection(null);
    }
    setMenuPos({ x, y });
  }, [locked, bridge, canvasRef]);

  useEffect(() => {
    const surface = canvasRef.current;

    if (!surface) {
      return;
    }
    surface.addEventListener('contextmenu', handleContextMenu);

    return () => {
      surface.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [canvasRef, handleContextMenu]);

  // Keyboard shortcuts: Ctrl+C, Ctrl+V within canvas scope
  useEffect(() => {
    if (locked) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      const isCopy = (e.metaKey || e.ctrlKey) && e.key === 'c' && !e.shiftKey;
      const isPaste = (e.metaKey || e.ctrlKey) && e.key === 'v' && !e.shiftKey;

      if (!isCopy && !isPaste) {
        return;
      }
      if (isEditableTarget(e.target)) {
        return;
      }
      if (!canvasRef.current?.parentElement?.contains(document.activeElement)) {
        return;
      }
      if (isCopy) {
        if (bridge.selectedIds.length === 0) {
          return;
        }
        e.preventDefault();
        copyToClipboard(bridge.selectedIds);
      } else if (isPaste) {
        e.preventDefault();
        pasteToCanvas({
          duplicateInternalItems: ids => {
            bridge.duplicate(ids);
          },
          importAssetFile: (kind, file) => {
            bridge.importAsset({ kind, source: { type: 'file', file }, select: true });
          },
        });
      }
    };

    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [locked, bridge.selectedIds, bridge]);

  // Close menu on selection change
  useEffect(() => {
    if (keepMenuOnSelectionRef.current) {
      keepMenuOnSelectionRef.current = false;

      return;
    }
    setMenuPos(null);
    setMenuSelection(null);
  }, [bridge.selectedIds]);

  /**
   * Shared download entry point. Animation items download the original GE file directly without an export dialog;
   * other types pass through to external `onExport` to open the format/size dialog. If a direct animation
   * download fails, fall back to the dialog rather than swallowing the error.
   */
  const handleExport = useCallback((): void => {
    const schemas = bridge.selectedItemSchemas;

    if (schemas.length === 1 && classifySelection(schemas) === 'single-effect') {
      const service = bridge.getCanvasExportService();
      const id = schemas[0].id;

      if (service && id) {
        void service.exportEffect(id)
          .then(result => {
            triggerDownload(result.fileName, result.blob);
          })
          .catch(() => {
            props.onExport();
          });

        return;
      }
    }
    props.onExport();
  }, [bridge, props]);

  const handleMenuClick = useCallback((action: ContextMenuAction): void => {
    switch (action.type) {
      case 'copy':
        copyToClipboard(bridge.selectedIds);

        break;
      case 'paste':
        pasteToCanvas({
          duplicateInternalItems: ids => {
            bridge.duplicate(ids);
          },
          importAssetFile: (kind, file) => {
            bridge.importAsset({ kind, source: { type: 'file', file }, select: true });
          },
        });

        break;
      case 'delete':
        bridge.deleteSelection();

        break;
      case 'reorder':
        bridge.reorder(action.reorderType);

        break;
      case 'group':
        bridge.groupSelection();

        break;
      case 'ungroup':
        bridge.ungroupSelection();

        break;
      case 'export':
        handleExport();

        break;
      case 'fitToSelection':
        bridge.fitSelected();

        break;
    }
  }, [bridge, props, handleExport]);

  // Upload handlers
  const uploadRef = useRef<HTMLInputElement>(null);
  const [uploadKind, setUploadKind] = useState<'image' | 'video'>('image');

  const triggerUpload = (kind: 'image' | 'video'): void => {
    setUploadKind(kind);
    if (uploadRef.current) {
      uploadRef.current.accept = kind === 'image' ? 'image/*' : 'video/*';
      uploadRef.current.click();
    }
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];

    if (!file) {
      return;
    }
    bridge.importAsset({
      kind: uploadKind,
      source: { type: 'file', file },
      select: true,
    });
    if (uploadRef.current) {
      uploadRef.current.value = '';
    }
  };

  const disabled = bridge.status !== 'ready';

  const selectedLayerRootId = bridge.selectedIds.length === 1 && supportsCanvasLayersPanel(bridge.selectedItemSchemas[0])
    ? bridge.selectedIds[0]
    : undefined;
  const layersPanelSupported = Boolean(selectedLayerRootId && bridge.getLayerTree(selectedLayerRootId).length > 0);
  const layersPanelVisible = layersPanelSupported && !hiddenLayersPanelIds.has(selectedLayerRootId ?? '');
  const toggleLayersPanel = useCallback((): void => {
    if (!selectedLayerRootId || !layersPanelSupported) {
      return;
    }
    setHiddenLayersPanelIds(previous => {
      const next = new Set(previous);

      if (next.has(selectedLayerRootId)) {
        next.delete(selectedLayerRootId);
      } else {
        next.add(selectedLayerRootId);
      }

      return next;
    });
  }, [layersPanelSupported, selectedLayerRootId]);

  const handleAddToChat = (): void => {
    if (bridge.selectedIds.length > 0) {
      props.onAddToChat(bridge.selectedIds, bridge.selectedItemSchemas);
    }
  };

  /**
   * Text toolbar Download button: call bridge.screenshotItem for the current text item,
   * then trigger a browser download from the PNG data URL.
   * Fall back to the general handleExport entry point (export dialog) on failure.
   */
  const handleTextDownload = useCallback((itemId: string) => {
    void bridge.screenshotItem(itemId).then(dataURL => {
      if (!dataURL) {
        handleExport();

        return;
      }
      const link = document.createElement('a');

      link.href = dataURL;
      link.download = `text_${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    });
  }, [bridge, handleExport]);

  return (
    <>
      <input ref={uploadRef} type='file' style={{ display: 'none' }} onChange={onFileChange} />
      <CanvasLeftToolbar
        locked={locked}
        disabled={disabled}
        currentStateId={bridge.currentStateId}
        itemCreateType={bridge.itemCreateType}
        onSetMoveTool={bridge.setMoveTool}
        onSetHandTool={bridge.setHandTool}
        onStartCreate={bridge.startCreate}
        onUploadImage={() => {
          triggerUpload('image');
        }}
        onUploadVideo={() => {
          triggerUpload('video');
        }}
        onUploadEffect={() => {
          setUploadDialogOpen(true);
        }}
        onUploadFile={props.projectId ? () => setFilesOpen(true) : undefined}
      />
      {filesOpen && props.projectId && <ProjectFilesDialog projectId={props.projectId}
        onAdd={bridge.attachProjectFile} onClose={() => { setFilesOpen(false); bridge.fitAll(); }} />}
      <CanvasLayersPanel bridge={bridge} locked={locked} disabled={disabled} visible={layersPanelVisible} selectionViewBox={bridge.selectionViewBox} canvasBounds={canvasBounds} />
      <CanvasContextMenu
        projectId={props.projectId}
        locked={locked}
        position={menuPos}
        selectedIds={menuSelection?.selectedIds ?? bridge.selectedIds}
        selectedItemSchemas={menuSelection?.selectedItemSchemas ?? bridge.selectedItemSchemas}
        onItemClick={handleMenuClick}
        onDismiss={() => {
          keepMenuOnSelectionRef.current = false;
          lastContextMenuEventRef.current = null;
          setMenuPos(null);
          setMenuSelection(null);
        }}
      />
      {!annotations?.active && <CanvasElementToolbar
        projectId={props.projectId}
        conversationId={props.conversationId}
        onManagePlugins={props.onManagePlugins}
        locked={locked}
        disabled={disabled}
        selectedIds={bridge.selectedIds}
        selectedItemSchemas={bridge.selectedItemSchemas}
        richTextRuns={bridge.richTextRuns}
        hasRichTextSelection={bridge.hasRichTextSelection}
        richTextUnderlineFollowsFont={bridge.richTextUnderlineFollowsFont}
        selectionViewBox={bridge.selectionViewBox}
        canvasBounds={canvasBounds}
        cropBox={bridge.cropBox}
        cropActive={bridge.currentStateId === OfficialStateId.IMAGE_CUT}
        expandBox={bridge.expandBox}
        expandActive={bridge.currentStateId === OfficialStateId.IMAGE_EXPAND}
        expandModels={bridge.imageExpandModels}
        expandModelsReady={bridge.imageExpandModelsReady}
        expandUnavailableMessage={bridge.imageExpandUnavailableMessage}
        expandStatus={bridge.imageExpandStatus}
        expandMessage={bridge.imageExpandMessage}
        expandProgress={bridge.imageExpandProgress}
        expandRetryAvailable={bridge.imageExpandRetryAvailable}
        onStartCrop={bridge.startImageCrop}
        onCancelCrop={bridge.cancelImageCrop}
        onConfigureCrop={bridge.configureImageCrop}
        onApplyCrop={bridge.applyImageCrop}
        onStartExpand={bridge.startImageExpand}
        onCancelExpand={bridge.cancelImageExpand}
        onRetryExpandImport={bridge.retryImageExpand}
        onConfigureExpand={bridge.configureImageExpand}
        onApplyExpand={bridge.applyImageExpand}
        onDownload={handleExport}
        onAddToChat={handleAddToChat}
        onSetFontFamily={bridge.setFontFamily}
        onUpdateTextProperty={bridge.updateTextProperty}
        onTextDownload={handleTextDownload}
        onSetFrameLayoutMode={bridge.setFrameLayoutMode}
        onUpdateItemProperty={bridge.updateItemProperty}
        layersPanelSupported={layersPanelSupported}
        layersPanelVisible={layersPanelVisible}
        onToggleLayersPanel={toggleLayersPanel}
      />}
      {!annotations?.active && <CanvasSelectionToolbar
        locked={locked}
        disabled={disabled}
        selectedIds={bridge.selectedIds}
        selectedItemSchemas={bridge.selectedItemSchemas}
        selectionViewBox={bridge.selectionViewBox}
        canvasBounds={canvasBounds}
        onUngroup={bridge.ungroupSelection}
        onGroup={bridge.groupSelection}
        onDownload={handleExport}
        onAlign={(t: AlignType) => {
          bridge.alignSelection(t);
        }}
        onDistribute={(t: DistributeType) => {
          bridge.distributeSelection(t);
        }}
        onSmartLayout={bridge.autoLayoutSelection}
        onAddToChat={handleAddToChat}
        layersPanelSupported={layersPanelSupported}
        layersPanelVisible={layersPanelVisible}
        onToggleLayersPanel={toggleLayersPanel}
      />}
      {uploadDialogOpen && (
        <CanvasUploadDialog
          onImport={file => {
            bridge.importAsset({ kind: 'effect', source: { type: 'file', file }, select: true });
            setUploadDialogOpen(false);
          }}
          onClose={() => {
            setUploadDialogOpen(false);
          }}
        />
      )}
    </>
  );
}
