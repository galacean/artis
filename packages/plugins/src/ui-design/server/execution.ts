import type { CreativeExecutionContext as Execution } from '@galacean/artis-app-server/plugin';
import type { DesignSystemRef } from '../protocol.js';

export type CreativeExecutionContext = Execution & {
  uiReferenceAssets?: { path: string; assetName: string }[];
  uiImagePolicy?: 'generate' | 'placeholder';
  uiDesignSystem?: DesignSystemRef;
};
