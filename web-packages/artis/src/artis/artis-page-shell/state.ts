import { useRef, useState } from 'react';
import type { AnyArtisErrorInfo } from '@galacean/artis';
import type { DesignSystemUiLanguage } from '@galacean/design-system-ui';
import { IMAGE_FIXTURES } from '../dev-fixtures';
import { SCENE_JSON_URL } from './helpers';
import type { ArtisInstance } from './helpers';
import type { ArtisDataFile } from './artis-data';
import type {
  CommandStackState,
  FeatureModuleId,
  GizmoRounds,
} from '../artis-page-controls/types';
import type {
  ElementListItem,
  FontFamilyCallbackScenarioState,
  MaskMode,
  SceneListItem,
  SceneSourceEditorItem,
  SelectedItemInfo,
} from '../artis-page-modules';

export type GizmoNode = {
  id: string;
  type: string;
  children?: { id: string; kind: 'click' | 'drag' | 'aux'; type: string }[];
}

export function useArtisPageShellState (isScene: boolean) {
  const containerRef = useRef<HTMLDivElement>(null);
  const artisRef = useRef<ArtisInstance | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [sceneStatus, setSceneStatus] = useState('未初始化');
  const [sceneSources, setSceneSources] = useState<SceneSourceEditorItem[]>([
    { id: 'src-1', url: SCENE_JSON_URL, views: [] },
  ]);
  const [sizeAdaptEnabled, setSizeAdaptEnabled] = useState(true);
  const [referenceLineEnabled, setReferenceLineEnabled] = useState(true);
  const [safeAreaShown, setSafeAreaShown] = useState(true);
  const [sceneList, setSceneList] = useState<SceneListItem[]>([]);
  const [lastLoadedKey, setLastLoadedKey] = useState<string | undefined>(undefined);
  const [currentState, setCurrentState] = useState('move');
  const [activeFeatureModule, setActiveFeatureModule] = useState<FeatureModuleId>(isScene ? 'scene' : 'properties');
  const [artisInstance, setArtisInstance] = useState<ArtisInstance | null>(null);
  const [designSystemLanguage, setDesignSystemLanguage] = useState<DesignSystemUiLanguage>('zh');
  const designSystemLanguageRef = useRef<DesignSystemUiLanguage>('zh');
  const [selectedInfo, setSelectedInfo] = useState<SelectedItemInfo | null>(null);
  const [brushSize, setBrushSize] = useState(10);
  const [maskMode, setMaskMode] = useState<MaskMode>('paint');
  const [maskColorInput, setMaskColorInput] = useState('#00FF00');
  const [maskBackgroundColorInput, setMaskBackgroundColorInput] = useState('#FFFFFF');
  const [textEditContent, setTextEditContent] = useState('');
  const [fontFamilyInput, setFontFamilyInput] = useState('__TODO_FONT_FAMILY__');
  const [fontUrlInput, setFontUrlInput] = useState('__TODO_FONT_URL__');
  const fontFamilyCallbackScenarioItemIdRef = useRef<string | undefined>(undefined);
  const [fontFamilyCallbackScenario, setFontFamilyCallbackScenario] = useState<FontFamilyCallbackScenarioState>({ status: 'idle' });
  const [fontPanelOpen, setFontPanelOpen] = useState(false);
  const [createType, setCreateType] = useState('none');
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [cutBox, setCutBox] = useState({ minX: 0, minY: 0, maxX: 300, maxY: 300 });
  const [expandBox, setExpandBox] = useState({ minX: -50, minY: -50, maxX: 350, maxY: 350 });
  const [loadingTipText, setLoadingTipText] = useState('处理中，10%');
  const [loadingTipPositionEnabled, setLoadingTipPositionEnabled] = useState(false);
  const [loadingTipPositionX, setLoadingTipPositionX] = useState(0);
  const [loadingTipPositionY, setLoadingTipPositionY] = useState(0);
  const [loadingGizmoTargetId, setLoadingGizmoTargetId] = useState<string | undefined>(undefined);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [spriteColorAdjustmentTargetId, setSpriteColorAdjustmentTargetId] = useState<string | null>(null);
  const [editProps, setEditProps] = useState<Record<string, string>>({});
  const [itemList, setItemList] = useState<ElementListItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [elementsSidebarOpen, setElementsSidebarOpen] = useState(() => typeof window === 'undefined' || window.innerWidth > 800);
  const [propertiesSidebarOpen, setPropertiesSidebarOpen] = useState(true);
  const [errorMonitorEnabled, setErrorMonitorEnabled] = useState(false);
  const [errorLogs, setErrorLogs] = useState<AnyArtisErrorInfo[]>([]);
  const [activeGizmos, setActiveGizmos] = useState<GizmoNode[]>([]);
  const [gizmoRounds, setGizmoRounds] = useState<GizmoRounds>({});
  const [commandStack, setCommandStack] = useState<CommandStackState>({ entries: [], currentIndex: -1, inSession: false });
  const gizmoDisplayIds = useRef<WeakMap<object, string>>(new WeakMap());
  const gizmoDisplayIdSeed = useRef(0);
  const replaceTimerRef = useRef<number | null>(null);
  const [localReplaceImageUrl, setLocalReplaceImageUrl] = useState(IMAGE_FIXTURES[0]?.url ?? IMAGE_FIXTURES[1]?.url ?? '');
  const refreshItemListRef = useRef<() => void>(() => undefined);
  const refreshSelectedInfoRef = useRef<() => void>(() => undefined);
  const refreshSceneListRef = useRef<() => void>(() => undefined);
  const getSelectedElementIdsRef = useRef<() => string[]>(() => []);
  const [artisDataFile, setArtisDataFile] = useState<ArtisDataFile>();
  const artisDataLoadIdRef = useRef(0);

  const addLog = (message: string) => {
    const timestamp = new Date().toLocaleTimeString();

    setLogs(prev => [...prev.slice(-19), `[${timestamp}] ${message}`]);
  };
  const getGizmoDisplayId = (gizmo: object): string => {
    const existingId = gizmoDisplayIds.current.get(gizmo);

    if (existingId) {
      return existingId;
    }
    const id = `gizmo-${++gizmoDisplayIdSeed.current}`;

    gizmoDisplayIds.current.set(gizmo, id);

    return id;
  };

  return {
    isScene, containerRef, artisRef, logs, setLogs, isPlaying, setIsPlaying, sceneStatus, setSceneStatus,
    sceneSources, setSceneSources, sizeAdaptEnabled, setSizeAdaptEnabled, referenceLineEnabled, setReferenceLineEnabled,
    safeAreaShown, setSafeAreaShown, sceneList, setSceneList, lastLoadedKey, setLastLoadedKey, currentState, setCurrentState,
    activeFeatureModule, setActiveFeatureModule, artisInstance, setArtisInstance, designSystemLanguage, setDesignSystemLanguage,
    designSystemLanguageRef, selectedInfo, setSelectedInfo, brushSize, setBrushSize, maskMode, setMaskMode, maskColorInput,
    setMaskColorInput, maskBackgroundColorInput, setMaskBackgroundColorInput, textEditContent, setTextEditContent,
    fontFamilyInput, setFontFamilyInput, fontUrlInput, setFontUrlInput, fontFamilyCallbackScenarioItemIdRef,
    fontFamilyCallbackScenario, setFontFamilyCallbackScenario, fontPanelOpen, setFontPanelOpen, createType, setCreateType,
    createMenuOpen, setCreateMenuOpen, cutBox, setCutBox, expandBox, setExpandBox, loadingTipText, setLoadingTipText,
    loadingTipPositionEnabled, setLoadingTipPositionEnabled, loadingTipPositionX, setLoadingTipPositionX, loadingTipPositionY,
    setLoadingTipPositionY, loadingGizmoTargetId, setLoadingGizmoTargetId, contextMenu, setContextMenu, editProps, setEditProps,
    itemList, setItemList, selectedIds, setSelectedIds, collapsedIds, setCollapsedIds, elementsSidebarOpen, setElementsSidebarOpen,
    propertiesSidebarOpen, setPropertiesSidebarOpen, spriteColorAdjustmentTargetId, setSpriteColorAdjustmentTargetId, errorMonitorEnabled, setErrorMonitorEnabled, errorLogs, setErrorLogs,
    activeGizmos, setActiveGizmos, gizmoRounds, setGizmoRounds, commandStack, setCommandStack,
    replaceTimerRef, localReplaceImageUrl, setLocalReplaceImageUrl, refreshItemListRef, refreshSelectedInfoRef, refreshSceneListRef,
    getSelectedElementIdsRef, artisDataFile, setArtisDataFile, artisDataLoadIdRef, addLog, getGizmoDisplayId,
  };
}

export type ArtisPageShellState = ReturnType<typeof useArtisPageShellState>
