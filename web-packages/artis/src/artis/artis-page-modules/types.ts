import type { FrameLayoutMode } from '@galacean/artis';

export enum SceneVideoExportRange {
  Full = 'full',
  SafeArea = 'safe-area',
}

export type SelectedItemInfo = {
  id: string;
  width: number;
  height: number;
  rotation: number;
  name: string;
  type: string;
  layoutMode?: FrameLayoutMode;
}

export type EditableBox = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type MaskMode = 'paint' | 'erase' | 'box-paint' | 'box-erase'
