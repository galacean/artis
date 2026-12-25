import dialogueData from './home-canvas-dialogue.json';
import type { HomeCanvasMessages } from './home-canvas-scene';

export type HomeCanvasDialogueStatus = 'understanding' | 'suggesting' | 'applying' | 'applied';
export type HomeCanvasDialogueActionKey = 'title' | 'description' | 'artwork' | 'artwork-transform';
export type HomeCanvasDialogueAction =
  | {
      type: 'text';
      itemId: 'canvas-title' | 'canvas-note';
      textKey: 'homeAgentCanvasEditedHeadline' | 'homeAgentCanvasEditedDescription';
      color: [number, number, number, number];
      position: Record<'desktop' | 'compact', [number, number]>;
      width: Record<'desktop' | 'compact', number>;
      revealDelayMs: number;
      durationMs: number;
    }
  | { type: 'replace-image'; itemId: 'canvas-image'; url: string }
  | {
      type: 'transform-image';
      itemId: 'canvas-image';
      position: [number, number];
      fitScale: [number, number];
      rotationDegrees: number;
      rotationDelayMs: number;
      durationMs: number;
    };

const messageKeys = [
  'homeAgentChatUserTitleRequest',
  'homeAgentChatAgentTitleSuggestion',
  'homeAgentChatUserTitleApproval',
  'homeAgentChatUserDescriptionRequest',
  'homeAgentChatAgentDescriptionSuggestion',
  'homeAgentChatUserDescriptionApproval',
  'homeAgentChatUserArtworkRequest',
  'homeAgentChatAgentArtworkSuggestion',
  'homeAgentChatUserArtworkApproval',
  'homeAgentChatUserArtworkTransformRequest',
  'homeAgentChatAgentArtworkTransformSuggestion',
  'homeAgentChatUserArtworkTransformApproval',
  'homeAgentChatAgentApplied',
] as const satisfies readonly (keyof HomeCanvasMessages)[];
const allowedMessageKeys = new Set<string>(messageKeys);
const allowedActionKeys = new Set<string>(['title', 'description', 'artwork', 'artwork-transform']);
const allowedStatuses = new Set<string>(['understanding', 'suggesting', 'applying', 'applied']);

export type HomeCanvasDialogueStep = {
  messageKey: (typeof messageKeys)[number];
  speaker: 'user' | 'agent';
  presentation: 'message' | 'suggestion';
  status: HomeCanvasDialogueStatus;
  typing: boolean;
  waitAfterMs: number;
  action?: HomeCanvasDialogueActionKey;
};

export type HomeCanvasDialogueMessage = {
  role: string;
  text: string;
  speaker: HomeCanvasDialogueStep['speaker'];
  presentation: HomeCanvasDialogueStep['presentation'];
};

export function parseHomeCanvasDialogueConfig(value: unknown): {
  steps: HomeCanvasDialogueStep[];
  actions: Record<HomeCanvasDialogueActionKey, HomeCanvasDialogueAction>;
} {
  if (!isRecord(value) || !isRecord(value.actions)) {
    throw new Error('Home canvas dialogue must define steps and actions');
  }
  const actionEntries = Object.entries(value.actions);

  if (actionEntries.length !== allowedActionKeys.size || actionEntries.some(([key]) => !allowedActionKeys.has(key))) {
    throw new Error('Home canvas dialogue defines an unknown or missing action');
  }

  const actions = value.actions as Record<HomeCanvasDialogueActionKey, HomeCanvasDialogueAction>;

  return {
    steps: parseHomeCanvasDialogueSteps(value.steps),
    actions,
  };
}

export function parseHomeCanvasDialogueSteps(value: unknown): HomeCanvasDialogueStep[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('Home canvas dialogue must contain at least one step');
  }

  return value.map((candidate, index) => {
    if (!isRecord(candidate)) {
      throw new Error(`Invalid home canvas dialogue step at index ${index}`);
    }

    const { action, messageKey, presentation, speaker, status, typing, waitAfterMs } = candidate;

    if (typeof messageKey !== 'string' || !allowedMessageKeys.has(messageKey)) {
      throw new Error(`Invalid home canvas dialogue message key at index ${index}`);
    }
    if (speaker !== 'user' && speaker !== 'agent') {
      throw new Error(`Invalid home canvas dialogue speaker at index ${index}`);
    }
    if (presentation !== 'message' && presentation !== 'suggestion') {
      throw new Error(`Invalid home canvas dialogue presentation at index ${index}`);
    }
    if (typeof status !== 'string' || !allowedStatuses.has(status)) {
      throw new Error(`Invalid home canvas dialogue status at index ${index}`);
    }
    if (typeof waitAfterMs !== 'number' || !Number.isFinite(waitAfterMs) || waitAfterMs < 0) {
      throw new Error(`Invalid home canvas dialogue wait at index ${index}`);
    }
    if (typing !== undefined && typeof typing !== 'boolean') {
      throw new Error(`Invalid home canvas dialogue typing flag at index ${index}`);
    }
    if (action !== undefined && (typeof action !== 'string' || !allowedActionKeys.has(action))) {
      throw new Error(`Invalid home canvas dialogue action at index ${index}`);
    }
    if (presentation === 'suggestion' && speaker !== 'agent') {
      throw new Error(`Only agent messages can be suggestions at index ${index}`);
    }
    if (typing === true && status !== 'understanding') {
      throw new Error(`Typing indicator requires understanding status at index ${index}`);
    }
    if (action !== undefined && (speaker !== 'user' || status !== 'applying')) {
      throw new Error(`Dialogue actions require an applying user message at index ${index}`);
    }

    return {
      messageKey: messageKey as HomeCanvasDialogueStep['messageKey'],
      speaker,
      presentation,
      status: status as HomeCanvasDialogueStatus,
      typing: typing === true,
      waitAfterMs,
      ...(action === undefined ? {} : { action: action as HomeCanvasDialogueActionKey }),
    };
  });
}

export const { steps: homeCanvasDialogueSteps, actions: homeCanvasDialogueActions } =
  parseHomeCanvasDialogueConfig(dialogueData);

export function getHomeCanvasDialogueMessages(messages: HomeCanvasMessages): HomeCanvasDialogueMessage[] {
  return homeCanvasDialogueSteps.map(step => ({
    role: step.speaker === 'user' ? messages.homeAgentChatUserRole : 'Artis',
    text: messages[step.messageKey],
    speaker: step.speaker,
    presentation: step.presentation,
  }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
