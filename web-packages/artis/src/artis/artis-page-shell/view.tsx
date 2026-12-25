import { AlignType, Artis, ArtisItemType, DistributeType, selectionSnapConfig, SceneArtis } from '@galacean/artis';
import type { ShapeDefinition } from '@galacean/artis';
import { CanvasToolbar } from '@/artis/components/canvas-toolbar';
import { useEffect, useState } from 'react';
import { ShapeToolMenu, GeometryToolbar, CommandStackPanel, ContextMenuItem, CreateMenuIcon, DiagnosticsPanel, MenuCheckIcon, PhaseBoxes, SidebarToggleIcon, ToolbarFontIcon, ToolbarTooltip } from '../artis-page-controls';
import { CardsModule, CreationModule, DiagnosticsModule, ElementList, InteractionModule, LoadingModule, PropertiesModule, GeometryModule, GeometryCreation, ResourcesModule, SceneModule, TextModule } from '../artis-page-modules';
import type { ArtisPageShellState } from './state';
import type { createSelectionActions } from './selection';
import type { createPropertyActions } from './properties';
import type { createCreationActions } from './creation';
import type { createResourceActions } from './resources';
import type { createResourceExtraActions } from './resources-extra';
import type { createSpriteTextActions } from './sprite';
import type { createDiagnosticsActions } from './diagnostics';
import type { createSceneActions } from './scene';
import type { useExportActions } from './export';
import type { useArtisPageShellRuntime } from './runtime';
import type { FeatureModuleId } from '../artis-page-controls/types';
import { SpriteColorAdjustmentPanel } from '../components/sprite-color-adjustment-panel';
import { SelectionImageIcon } from './selection-image-icon';

/**
 * @internal
 * 演示页视图所需的页面状态、各模块操作、运行时控制及功能面板配置。
 * 图片拖入和资源操作由对应 action 提供，视图负责事件绑定与组件展示。
 */
type ArtisPageShellViewProps = ArtisPageShellState & ReturnType<typeof useArtisPageShellRuntime> & ReturnType<typeof createSelectionActions> & ReturnType<typeof createPropertyActions> & ReturnType<typeof createCreationActions> & ReturnType<typeof createResourceActions> & ReturnType<typeof createResourceExtraActions> & ReturnType<typeof createSpriteTextActions> & ReturnType<typeof createDiagnosticsActions> & ReturnType<typeof createSceneActions> & ReturnType<typeof useExportActions> & { artisMode: 'editor' | 'scene'; featureModuleTabs: readonly { id: FeatureModuleId; label: string }[]; designSystemArtis: Artis | null; designSystemSelected: boolean }

/**
 * @internal
 * 渲染 Artis 演示页画布、工具栏与功能面板，在编辑器模式接入文件拖入及图片选区图标。
 * @param props 页面状态、操作回调和当前运行模式
 * @returns 演示页组件树
 */
export function ArtisPageShellView (props: ArtisPageShellViewProps) {
  const {
    isScene, featureModuleTabs, containerRef, artisRef, artisInstance, spriteColorAdjustmentTargetId, setSpriteColorAdjustmentTargetId, activeGizmos, gizmoRounds, createMenuOpen, setCreateMenuOpen, CREATE_MENU_ITEMS, getCurrentCreateMenuItem, handleSelectCreateTool, STATE_TOOLS, currentState,
    handleActivateCreateTool, handleSwitchState, fontPanelOpen, setFontPanelOpen, setActiveFeatureModule, addLog, contextMenu, setContextMenu, handleBringToFront, handleMoveUp, handleMoveDown, handleSendToBack, handleGroup, handleUngroup,
    handleScreenshotSelection, handleOpenSpriteColorAdjustment, selectedIds, handleAlign, handleDistribute, elementsSidebarOpen, itemList, collapsedIds, setElementsSidebarOpen, handleSelectItemFromList, handleToggleItemVisibility, toggleNodeCollapse, propertiesSidebarOpen, setPropertiesSidebarOpen,
    activeFeatureModule, sceneStatus, isPlaying, referenceLineEnabled, safeAreaShown, sceneSources, sizeAdaptEnabled, sceneList, setReferenceLineEnabled, setSafeAreaShown, setSizeAdaptEnabled, updateSourceUrl, removeSource, addSource, updateView,
    removeView, addView, handleInitArtis, handleLoadJson, handlePlay, handlePause, handleSwitchScene, selectedInfo, editProps, designSystemArtis, designSystemSelected, designSystemLanguage, handleSwitchBackground, setEditProps, handleUpdateProperty,
    handleBatchUpdateTextProperties, handleToggleFrameLayoutMode, handleDesignSystemLanguageChange, cutBox, expandBox, textEditContent, brushSize, maskMode, maskColorInput, maskBackgroundColorInput, createType, setCutBox, handleApplyCutBox,
    setExpandBox, handleApplyExpandBox, setTextEditContent, handleInitSpriteTextEdit, handleApplySpriteText, handleBrushSizeChange, handleMaskModeChange, handleApplyMask, handleClearMask, setMaskColorInput, setMaskBackgroundColorInput, handleApplyMaskColors,
    handleSetMaskImage, fontFamilyInput, fontUrlInput, fontFamilyCallbackScenario, setFontFamilyInput, setFontUrlInput, handleApplyFontFamily, handleCreateFontFamilyCallbackScenario, handleInputFontFamilyCallbackScenario,
    handleAddElement, handleCreateFrameAnimation, handleBatchCreateImages, handleCreateDebuggerSortElements, handleCreateCenteredImage, handleCreateUploadedImageWithInitPosition, handleCanvasDrop, handleChangeSelectedImage, handleBatchCreateNestedTopo, handleTestResourceErrorRecovery, handleLoadItemsJson,
    artisDataFile, handleLoadArtisDataFile, handleInitSceneFromArtisData, handleCreateItemsFromArtisData,
    localReplaceImageUrl, setLocalReplaceImageUrl, handleLocalImagePicked, handleLocalVideoPicked, handleCreateEmptyVideoThenReplace, handleCreateEmptyVideoThenSetSource, handleCreateEmptySpriteThenReplace, handleInspectSelectedPreviewResource,
    handleCreateEmptyEffectsThenReplace, handleSwitchSelectedImageHistoried, handleSwitchSelectedResource, handleCreateEffectsFromFixture, handleAddGenerator, handleSetGeneratorResource, loadingTipText, loadingTipPositionEnabled, loadingTipPositionX,
    loadingTipPositionY, setLoadingTipText, setLoadingTipPositionEnabled, setLoadingTipPositionX, setLoadingTipPositionY, canCreateLoadingTarget,
    hasActiveLoadingGizmo, handleCreateLoadingTarget, handleOpenLoadingGizmo, handleUpdateLoadingGizmo, handleCloseLoadingGizmo, errorMonitorEnabled, errorLogs,
    handleTriggerContextLost, handleManualRecreate, handleToggleErrorMonitor, handleClearErrorLogs, handleTriggerCommandError, handleTriggerMethodError, handleTriggerSnapshotPreview, handleCollectStatsReport, handleDispose, logs, commandStack, handleJumpHistory,
    handleAddHtmlCardScenario, handleRunDesignSystemScenario, handleCaptureSelectedCardCover,
    canExportEffects, videoExportProgress, handleExportSceneVideo, handleExportEffectsVideo, handleExportEffectsJson, handleCancelVideoExport,
  } = props;
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const [selectedShape, setSelectedShape] = useState<ShapeDefinition['type']>('rect');

  useEffect(() => {
    if (!shapeMenuOpen) { return; }
    const close = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-shape-tool]')) {
        setShapeMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setShapeMenuOpen(false); }
    };

    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [shapeMenuOpen]);

  const handleSelectGeometryTool = (tool: 'shape' | 'pen', primitive = selectedShape) => {
    if (tool === 'shape') {
      setSelectedShape(primitive);
      artisInstance?.operations.openShapeGizmo(primitive);
    } else {
      artisInstance?.operations.openPenGizmo();
    }
    setCreateMenuOpen(false);
    setShapeMenuOpen(false);
    setPropertiesSidebarOpen(true);
    setActiveFeatureModule('properties');
  };
  const layerVisibilityDisabled = artisInstance instanceof SceneArtis && (
    artisInstance.playing || sceneList.some(scene => scene.active && scene.readonly)
  );

  return (
    <div className='artis-page-root'>
      <ElementList
        open={elementsSidebarOpen}
        items={itemList}
        selectedIds={selectedIds}
        collapsedIds={collapsedIds}
        visibilityDisabled={layerVisibilityDisabled}
        onClose={() => {
          artisInstance?.operations.setHoverItem();
          setElementsSidebarOpen(false);
        }}
        onSelect={handleSelectItemFromList}
        onHover={id => {
          artisInstance?.operations.setHoverItem(id);
        }}
        onHoverEnd={() => {
          artisInstance?.operations.setHoverItem();
        }}
        onToggleCollapse={toggleNodeCollapse}
        onToggleVisibility={handleToggleItemVisibility}
      />

      <div
        ref={containerRef}
        className={'artis-page-canvas-area' + (!elementsSidebarOpen && !propertiesSidebarOpen ? ' is-fullscreen' : '')}
        onDragOver={isScene ? undefined : event => {
          if (event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
          }
        }}
        onDrop={isScene ? undefined : event => { void handleCanvasDrop(event); }}
      >
        {artisInstance instanceof Artis && <SelectionImageIcon artis={artisInstance} />}
        {!elementsSidebarOpen && (
          <button
            type='button'
            className='artis-page-sidebar-restore is-left'
            aria-label='展开元素列表'
            title='展开元素列表'
            onClick={() => setElementsSidebarOpen(true)}
          >
            <SidebarToggleIcon direction='right' />
          </button>
        )}
        {!propertiesSidebarOpen && (
          <button
            type='button'
            className='artis-page-sidebar-restore is-right'
            aria-label='展开属性列表'
            title='展开属性列表'
            onClick={() => setPropertiesSidebarOpen(true)}
          >
            <SidebarToggleIcon direction='left' />
          </button>
        )}
        {/* Active Gizmos 保留为画布只读浮层；Command Stack 已收进右侧面板。 */}
        <div className='artis-page-side-panels'>
          {/* GizmoManager.activeGizmos 实时条：每个 active gizmo 一个小矩形，并列成一行；
            当前 Editor2D.capturedGizmo 对应的 chip 高亮（蓝）。*/}
          <div className='artis-page-gizmo-strip' aria-label='当前 active gizmo 列表'>
            <div className='artis-page-gizmo-strip-header'>
              <span className='artis-page-gizmo-strip-title'>Active Gizmos</span>
              <span className='artis-page-gizmo-strip-count'>{activeGizmos.length}</span>
            </div>
            <div className='artis-page-gizmo-list'>
              {activeGizmos.length === 0
                ? <span className='artis-page-gizmo-chip is-empty'>— 无 active gizmo —</span>
                : activeGizmos.map(node => {
                  // 主 gizmo 行：行底色不高亮，仅靠 D/M/Dg/U 方块累计换色承载信息（四相位统一机制）。
                  return (
                    <div key={node.id} className='gizmo-chip-shell'>
                      <div className='artis-page-gizmo-chip' title={node.type}>
                        <span className='artis-page-gizmo-chip-name'>{node.type}</span>
                        <PhaseBoxes id={node.id} rounds={gizmoRounds} />
                      </div>
                      {node.children && node.children.length > 0 && (
                        <div className='artis-page-gizmo-sublist'>
                          {node.children.map((child, ci) => (
                            <div key={`${child.id}:${child.kind}:${ci}`} className='artis-page-gizmo-sub' title={`${child.kind} → ${child.type}`}>
                              <span className='artis-page-gizmo-sub-kind'>{child.kind === 'click' ? 'c' : child.kind === 'drag' ? 'd' : 'a'}</span>
                              <span className='artis-page-gizmo-sub-name'>{child.type}</span>
                              <PhaseBoxes id={child.id} rounds={gizmoRounds} small />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
        <div className='artis-page-state-toolbar-shell'>
          {createMenuOpen && (
            <div className='artis-page-create-menu' role='menu'>
              {CREATE_MENU_ITEMS.map(({ type, label, icon }) => {
                const active = currentState === 'itemCreate' && getCurrentCreateMenuItem().type === type;

                return (
                  <button
                    key={type}
                    type='button'
                    role='menuitemradio'
                    aria-checked={active}
                    className={'artis-page-create-menu-item' + (active ? ' is-active' : '')}
                    onClick={() => handleSelectCreateTool(type, label)}
                  >
                    <MenuCheckIcon checked={active} />
                    <CreateMenuIcon kind={icon} className='artis-page-create-menu-icon' />
                    <span className='artis-page-create-menu-label'>{label}</span>
                  </button>
                );
              })}
              <button type='button' role='menuitem' className='artis-page-create-menu-item' onClick={() => { void handleCreateFrameAnimation(); }}>
                <MenuCheckIcon checked={false} />
                <CreateMenuIcon kind='image' className='artis-page-create-menu-icon' />
                <span className='artis-page-create-menu-label'>创建帧动画</span>
              </button>
            </div>
          )}
          {shapeMenuOpen && (
            <ShapeToolMenu selected={selectedShape} onSelect={shape => {
              setSelectedShape(shape);
              setShapeMenuOpen(false);
            }} />
          )}
          <div className='artis-page-state-toolbar'>
            {STATE_TOOLS.filter(tool => artisInstance?.states.get(tool.id)).map(({ id, label, icon: Icon }, index) => {
              const active = currentState === id;
              const showDivider = index === 2 || index === 6;

              if (id === 'itemCreate') {
                const createItem = getCurrentCreateMenuItem();

                return [
                  showDivider ? <span key={id + '-divider'} className='artis-page-state-toolbar-divider' aria-hidden='true' /> : null,
                  <div key={id} className='artis-page-state-create-tool' role='group' aria-label={label}>
                    <button
                      type='button'
                      aria-label={`${label}: ${createItem.label}`}
                      aria-pressed={active}
                      className={'artis-page-state-tool artis-page-state-create-main' + (active ? ' is-active' : '')}
                      onClick={() => { handleActivateCreateTool(); artisInstance?.renderer.player.canvas.focus(); }}
                    >
                      <CreateMenuIcon kind={createItem.icon} className='artis-page-state-tool-icon' />
                      <ToolbarTooltip label={createItem.label} />
                    </button>
                    <button
                      type='button'
                      aria-label='Create menu'
                      className={'artis-page-state-create-trigger' + (createMenuOpen ? ' is-open' : '')}
                      aria-haspopup='menu'
                      aria-expanded={createMenuOpen}
                      onClick={event => {
                        event.stopPropagation();
                        setCreateMenuOpen(open => !open);
                      }}
                    >
                      <svg className='artis-page-state-tool-chevron' viewBox='0 0 8 8' fill='none' aria-hidden='true'>
                        <path d='M2 3L4 5L6 3' stroke='currentColor' strokeWidth='0.8' strokeLinecap='round' strokeLinejoin='round' />
                      </svg>
                    </button>
                  </div>,
                ];
              }

              return [
                showDivider ? <span key={id + '-divider'} className='artis-page-state-toolbar-divider' aria-hidden='true' /> : null,
                <button
                  key={id}
                  type='button'
                  aria-label={label}
                  aria-pressed={active}
                  className={'artis-page-state-tool' + (active ? ' is-active' : '')}
                  onClick={() => { handleSwitchState(id); artisInstance?.renderer.player.canvas.focus(); }}
                >
                  <Icon className='artis-page-state-tool-icon' />
                  <ToolbarTooltip label={label} />
                </button>,
              ];
            })}
            <GeometryToolbar
              currentState={currentState}
              selectedShape={selectedShape}
              menuOpen={shapeMenuOpen}
              onSelectTool={handleSelectGeometryTool}
              onToggleShapeMenu={() => {
                setCreateMenuOpen(false);
                setShapeMenuOpen(open => !open);
              }}
            />
            {/* 修改文字字体：仅面板开关，不接入 Artis 状态机。
              通过 item.setFontFamily 命令下发，复用当前 move 状态选中元素。 */}
            <span className='artis-page-state-toolbar-divider' aria-hidden='true' />
            <button
              key='textFont'
              type='button'
              aria-label='修改文字字体'
              aria-pressed={fontPanelOpen}
              className={'artis-page-state-tool' + (fontPanelOpen ? ' is-active' : '')}
              onClick={() => {
                setFontPanelOpen(open => !open);
                setPropertiesSidebarOpen(true);
                setActiveFeatureModule('create');
              }}
            >
              <ToolbarFontIcon className='artis-page-state-tool-icon' />
              <ToolbarTooltip label='修改文字字体' />
            </button>
          </div>
        </div>
      </div>

      <SpriteColorAdjustmentPanel
        artis={artisInstance}
        targetId={spriteColorAdjustmentTargetId}
        onClose={() => setSpriteColorAdjustmentTargetId(null)}
      />

      {videoExportProgress !== null && (
        <div className='artis-page-export-status' role='status'>
          <span>正在导出视频… {videoExportProgress}%</span>
          <progress aria-label='视频导出进度' value={videoExportProgress} max={100} />
          <button type='button' onClick={handleCancelVideoExport}>取消导出</button>
        </div>
      )}

      {/* 左下角画布工具条：撤销/重做 · zoom · 适应画布 · 一键智能排版（共享组件）
        锚定在 .artis-page-canvas-area（容器，position:relative）左下角，与底部居中 state-toolbar 不重叠。
        theme="light"：与页面浅色浮层控件（state-toolbar / gizmo-strip）配色一致，不走默认暗色。 */}
      <CanvasToolbar
        artis={artisRef.current}
        theme="light"
        onAutoLayoutApplied={({ scope, selectedCount }) => {
          addLog(scope === 'selection'
            ? `智能排版：仅排版 ${selectedCount} 个选中元素`
            : `智能排版：排版全部元素（当前选中 ${selectedCount} 个）`);
        }}
      />

      {/* 右键菜单 */}
      {contextMenu && (
        <div
          className='artis-page-context-menu'
          style={{ left: contextMenu.x, top: contextMenu.y }}
          role='menu'
          onClick={() => setContextMenu(null)}
        >
          <ContextMenuItem icon='↟' onClick={handleBringToFront}>置顶</ContextMenuItem>
          <ContextMenuItem icon='↑' onClick={handleMoveUp}>上移一层</ContextMenuItem>
          <ContextMenuItem icon='↓' onClick={handleMoveDown}>下移一层</ContextMenuItem>
          <ContextMenuItem icon='↡' onClick={handleSendToBack}>置底</ContextMenuItem>
          {canExportEffects && (
            <>
              <div role='separator' className='artis-page-context-menu-divider' />
              <ContextMenuItem icon='▶' disabled={videoExportProgress !== null} onClick={handleExportEffectsVideo}>导出视频</ContextMenuItem>
              <ContextMenuItem icon='↓' onClick={handleExportEffectsJson}>导出动效</ContextMenuItem>
            </>
          )}
          {selectedInfo?.type === ArtisItemType.SPRITE && (
            <>
              <div role='separator' className='artis-page-context-menu-divider' />
              <ContextMenuItem icon='◉' onClick={handleOpenSpriteColorAdjustment}>调色</ContextMenuItem>
            </>
          )}
          <div role='separator' className='artis-page-context-menu-divider' />
          <ContextMenuItem icon='□' onClick={handleGroup}>打组</ContextMenuItem>
          <ContextMenuItem icon='▢' onClick={handleUngroup}>取消打组</ContextMenuItem>
          {selectedIds.length > 0 && (
            <>
              <div role='separator' className='artis-page-context-menu-divider' />
              <ContextMenuItem icon='▣' onClick={handleScreenshotSelection}>保存选中截图</ContextMenuItem>
            </>
          )}
          <div role='separator' className='artis-page-context-menu-divider' />
          <div className='artis-page-context-menu-section'>对齐</div>
          {([
            { type: AlignType.LEFT, label: '左对齐', icon: '◧' },
            { type: AlignType.HORIZONTAL_CENTER, label: '水平居中', icon: '▣' },
            { type: AlignType.RIGHT, label: '右对齐', icon: '◨' },
            { type: AlignType.TOP, label: '顶对齐', icon: '⊤' },
            { type: AlignType.VERTICAL_CENTER, label: '垂直居中', icon: '▥' },
            { type: AlignType.BOTTOM, label: '底对齐', icon: '⊥' },
          ] as const).map(({ type, label, icon }) => (
            <ContextMenuItem key={type} icon={icon} onClick={() => handleAlign(type, label)}>{label}</ContextMenuItem>
          ))}
          <div role='separator' className='artis-page-context-menu-divider' />
          <div className='artis-page-context-menu-section'>分布</div>
          {([
            { type: DistributeType.HORIZONTAL_SPACING, label: '水平分布', icon: '⇔' },
            { type: DistributeType.VERTICAL_SPACING, label: '垂直分布', icon: '⇕' },
          ] as const).map(({ type, label, icon }) => (
            <ContextMenuItem key={type} icon={icon} onClick={() => handleDistribute(type, label)}>{label}</ContextMenuItem>
          ))}
        </div>
      )}

      {/* 控制面板 */}
      <div
        className={'artis-page-control-panel' + (propertiesSidebarOpen ? '' : ' is-collapsed')}
        role='complementary'
        aria-label='属性列表'
        aria-hidden={!propertiesSidebarOpen}
      >
        <header className='artis-page-panel-header'>
          <div className='artis-page-panel-title-row'>
            <h3 className='artis-page-panel-title'>属性列表</h3>
            <div className='artis-page-panel-title-actions'>
              <span className='artis-page-panel-mode'>{isScene ? 'JSON Scene' : 'Editor'}</span>
              <button
                type='button'
                className='artis-page-sidebar-collapse-button'
                aria-label='收起属性列表'
                title='收起属性列表'
                onClick={() => setPropertiesSidebarOpen(false)}
              >
                <SidebarToggleIcon direction='right' />
              </button>
            </div>
          </div>
          <div className='artis-page-module-tabs' role='tablist' aria-label='功能模块'>
            {featureModuleTabs.map(tab => {
              const active = activeFeatureModule === tab.id;

              return (
                <button
                  key={tab.id}
                  id={`artis-page-tab-${tab.id}`}
                  type='button'
                  role='tab'
                  aria-controls={`artis-page-panel-${tab.id}`}
                  aria-selected={active}
                  className={'artis-page-module-tab' + (active ? ' is-active' : '')}
                  onClick={() => setActiveFeatureModule(tab.id)}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </header>

        <div
          id={`artis-page-panel-${activeFeatureModule}`}
          className='artis-page-content'
          role='tabpanel'
          aria-labelledby={`artis-page-tab-${activeFeatureModule}`}
        >

          <SceneModule
            active={activeFeatureModule === 'scene' && isScene}
            status={sceneStatus}
            isPlaying={isPlaying}
            time={artisRef.current && 'time' in artisRef.current ? Math.round(artisRef.current.time * 100) / 100 : 0}
            referenceLineEnabled={referenceLineEnabled}
            safeAreaShown={safeAreaShown}
            sources={sceneSources}
            sizeAdaptEnabled={sizeAdaptEnabled}
            scenes={sceneList}
            onReferenceLineChange={enabled => {
              setReferenceLineEnabled(enabled);
              (artisRef.current as SceneArtis | null)?.gizmoManager?.configs.set(selectionSnapConfig, { enabled });
            }}
            onSafeAreaShownChange={enabled => {
              setSafeAreaShown(enabled);
              (artisRef.current as SceneArtis | null)?.setSafeAreaEnabled(enabled);
            }}
            onSizeAdaptChange={setSizeAdaptEnabled}
            onSourceUrlChange={updateSourceUrl}
            onSourceRemove={removeSource}
            onSourceAdd={addSource}
            onViewChange={updateView}
            onViewRemove={removeView}
            onViewAdd={addView}
            onInitialize={handleInitArtis}
            onLoadJson={handleLoadJson}
            onPlay={handlePlay}
            onPause={handlePause}
            onSceneSwitch={handleSwitchScene}
            exportingVideo={videoExportProgress !== null}
            onExportVideo={handleExportSceneVideo}
          />

          <PropertiesModule
            active={activeFeatureModule === 'properties'}
            artis={artisInstance}
            currentState={currentState}
            selectedInfo={selectedInfo}
            editProps={editProps}
            designSystemArtis={designSystemArtis}
            designSystemSelected={designSystemSelected}
            designSystemLanguage={designSystemLanguage}
            onSwitchBackground={handleSwitchBackground}
            onPropertyDraftChange={(key, value) => setEditProps(previous => ({ ...previous, [key]: value }))}
            onPropertyCommit={handleUpdateProperty}
            onBatchUpdateTextProperties={handleBatchUpdateTextProperties}
            onToggleFrameLayoutMode={handleToggleFrameLayoutMode}
            onDesignSystemLanguageChange={handleDesignSystemLanguageChange}
          />

          <GeometryModule artis={artisInstance} active={activeFeatureModule === 'properties'} currentState={currentState} />

          <InteractionModule
            active={activeFeatureModule === 'properties' && ['imageCut', 'imageExpand', 'imageTextEdit', 'imageMask'].includes(currentState)}
            currentState={currentState}
            selectedInfo={selectedInfo}
            cutBox={cutBox}
            expandBox={expandBox}
            textEditContent={textEditContent}
            brushSize={brushSize}
            maskMode={maskMode}
            maskColor={maskColorInput}
            maskBackgroundColor={maskBackgroundColorInput}
            createType={createType}
            onCutBoxChange={setCutBox}
            onApplyCutBox={handleApplyCutBox}
            onExpandBoxChange={setExpandBox}
            onApplyExpandBox={handleApplyExpandBox}
            onTextEditContentChange={setTextEditContent}
            onInitSpriteTextEdit={handleInitSpriteTextEdit}
            onApplySpriteText={handleApplySpriteText}
            onBrushSizeChange={handleBrushSizeChange}
            onMaskModeChange={handleMaskModeChange}
            onApplyMask={handleApplyMask}
            onClearMask={handleClearMask}
            onMaskColorChange={setMaskColorInput}
            onMaskBackgroundColorChange={setMaskBackgroundColorInput}
            onApplyMaskColors={handleApplyMaskColors}
            onSetMaskImage={handleSetMaskImage}
            onCreateTypeChange={handleSelectCreateTool}
          />

          <CreationModule
            active={activeFeatureModule === 'create'}
            onAddElement={handleAddElement}
            onBatchCreateImages={handleBatchCreateImages}
            onCreateDebuggerSortElements={handleCreateDebuggerSortElements}
            onCreateCenteredImage={handleCreateCenteredImage}
            onCreateUploadedImageWithInitPosition={files => { void handleCreateUploadedImageWithInitPosition(files); }}
            onChangeSelectedImage={handleChangeSelectedImage}
            onBatchCreateNestedTopo={handleBatchCreateNestedTopo}
            onTestResourceErrorRecovery={handleTestResourceErrorRecovery}
            onLoadItemsJson={isScene ? undefined : () => { void handleLoadItemsJson(); }}
            artisDataFile={artisDataFile && { name: artisDataFile.name, itemCount: artisDataFile.data.items.length }}
            onLoadArtisDataFile={file => { void handleLoadArtisDataFile(file); }}
            onInitSceneFromArtisData={isScene ? undefined : () => { void handleInitSceneFromArtisData(); }}
            onCreateItemsFromArtisData={() => { void handleCreateItemsFromArtisData(); }}
          />

          {activeFeatureModule === 'create' && (
            <GeometryCreation onSelectTool={handleSelectGeometryTool} />
          )}

          <TextModule
            active={activeFeatureModule === 'create'}
            panelOpen={fontPanelOpen}
            selectedInfo={selectedInfo}
            fontFamily={fontFamilyInput}
            fontUrl={fontUrlInput}
            scenario={fontFamilyCallbackScenario}
            onFontFamilyChange={setFontFamilyInput}
            onFontUrlChange={setFontUrlInput}
            onApplyFontFamily={() => { void handleApplyFontFamily(); }}
            onCreateScenario={() => { void handleCreateFontFamilyCallbackScenario(); }}
            onInputScenario={() => { void handleInputFontFamilyCallbackScenario(); }}
          />

          <CardsModule
            active={activeFeatureModule === 'cards' && !isScene}
            htmlCard={artisInstance?.htmlCard}
            selectedItemId={selectedIds.length === 1 ? selectedIds[0] : undefined}
            designSystemSelected={designSystemSelected}
            language={designSystemLanguage}
            onLanguageChange={handleDesignSystemLanguageChange}
            onRunDesignSystemScenario={handleRunDesignSystemScenario}
            onAddHtmlCardScenario={handleAddHtmlCardScenario}
            onCaptureSelectedCardCover={() => { void handleCaptureSelectedCardCover(); }}
          />

          <ResourcesModule
            active={activeFeatureModule === 'resources'}
            replaceImageUrl={localReplaceImageUrl}
            onReplaceImageUrlChange={setLocalReplaceImageUrl}
            onLocalImagePicked={handleLocalImagePicked}
            onLocalVideoPicked={handleLocalVideoPicked}
            onCreateEmptyVideoThenReplace={handleCreateEmptyVideoThenReplace}
            onCreateEmptyVideoThenSetSource={handleCreateEmptyVideoThenSetSource}
            onCreateEmptySpriteThenReplace={handleCreateEmptySpriteThenReplace}
            onInspectSelectedPreviewResource={handleInspectSelectedPreviewResource}
            onCreateEmptyEffectsThenReplace={handleCreateEmptyEffectsThenReplace}
            onSwitchSelectedImageHistoried={handleSwitchSelectedImageHistoried}
            onSwitchSelectedResource={handleSwitchSelectedResource}
            onCreateEffectsFromFixture={handleCreateEffectsFromFixture}
            onAddGenerator={handleAddGenerator}
            onSetGeneratorResource={handleSetGeneratorResource}
          />

          <LoadingModule
            active={activeFeatureModule === 'loading'}
            hasSelection={selectedIds.length > 0}
            hasActiveLoadingGizmo={hasActiveLoadingGizmo}
            canCreateTarget={canCreateLoadingTarget}
            text={loadingTipText}
            positionEnabled={loadingTipPositionEnabled}
            positionX={loadingTipPositionX}
            positionY={loadingTipPositionY}
            onCreateTarget={content => { void handleCreateLoadingTarget(content); }}
            onTextChange={setLoadingTipText}
            onPositionEnabledChange={setLoadingTipPositionEnabled}
            onPositionXChange={setLoadingTipPositionX}
            onPositionYChange={setLoadingTipPositionY}
            onOpen={handleOpenLoadingGizmo}
            onUpdate={handleUpdateLoadingGizmo}
            onClose={handleCloseLoadingGizmo}
          />

          <DiagnosticsModule
            active={activeFeatureModule === 'diagnostics'}
            monitorEnabled={errorMonitorEnabled}
            errors={errorLogs}
            onTriggerContextLost={handleTriggerContextLost}
            onManualRecreate={handleManualRecreate}
            onToggleMonitor={handleToggleErrorMonitor}
            onClearErrors={handleClearErrorLogs}
            onTriggerCommandError={handleTriggerCommandError}
            onTriggerMethodError={handleTriggerMethodError}
            onTriggerSnapshot={handleTriggerSnapshotPreview}
            onCollectStatsReport={handleCollectStatsReport}
            onDispose={handleDispose}
          />
        </div>

        <DiagnosticsPanel logs={logs} />
        <CommandStackPanel commandStack={commandStack} onJump={handleJumpHistory} />
      </div>
    </div>
  );
}
