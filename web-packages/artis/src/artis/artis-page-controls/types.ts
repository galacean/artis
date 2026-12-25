import type { ItemCreateType } from '@galacean/artis';

export type ToolbarIconProps = { className?: string }

export type CreateMenuIconKind = 'frame' | 'text' | 'richtext' | 'image' | 'video'

export type CreateMenuItem = {
  type: ItemCreateType;
  label: string;
  icon: CreateMenuIconKind;
}

export type GizmoRound = {
  colorIdx: number;
  down: boolean;
  move: boolean;
  drag: boolean;
  up: boolean;
}

export type GizmoRounds = Record<string, GizmoRound>

export type CommandStackEntry = {
  commandId: string;
  index: number;
}

export type CommandStackState = {
  entries: CommandStackEntry[];
  currentIndex: number;
  inSession: boolean;
}

export type FeatureModuleId =
  | 'properties'
  | 'scene'
  | 'create'
  | 'cards'
  | 'resources'
  | 'loading'
  | 'diagnostics'

export type FeatureModuleTab = {
  id: FeatureModuleId;
  label: string;
}
