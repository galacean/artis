import { createContext } from 'react';
import type { ReactNode } from 'react';
import type { ChatMessageRecord, RunTask } from '@galacean/artis-app-protocol';
import type { ArtisCanvasBridgeState } from '../canvas/use-artis-canvas-bridge';
import type { CanvasExportDialogProps } from '../canvas/canvas-export-dialog';
import type { ChatComposerProps } from '../chat/chat-composer';
import type { ChatBlock } from '../chat/model/fold-agent-events';

export interface SessionInput {
  projectId: string;
  conversationId: string;
  messages: ChatMessageRecord[];
  activeRunId?: string;
  present: boolean;
  canvas: Pick<ArtisCanvasBridgeState, 'status' | 'fitSelected' | 'dataVersion'>;
}

export type ComposerSlots = (actions: Pick<ChatComposerProps, 'active' | 'canSend' | 'onSend'>) => Pick<ChatComposerProps, 'slots' | 'beforeInput'>;
export type RenderPluginBlock = (block: ChatBlock, actions: {
  canvasReady: boolean;
  suggestedActionsDisabled: boolean;
  onSendSuggestedAction?: (message: string, task?: RunTask) => Promise<void>;
}) => ReactNode;

export interface WorkspaceSession {
  composer?: ComposerSlots;
  afterSend?(task: RunTask): void;
  renderBlock?: RenderPluginBlock;
  selectionExport?: CanvasExportDialogProps['selectionExport'];
}

export const PluginBlocks = createContext<RenderPluginBlock | undefined>(undefined);
