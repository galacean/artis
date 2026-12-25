import type { MediaTaskStatus } from '@galacean/artis-app-protocol';
import { translate as t } from './instance';
import type { StaticTranslationKey, Translate } from './instance';
const ERROR_KEYS = {
  PROJECT_NOT_FOUND: 'app:projectUnavailable.thisItemCannotBeFound',
  CONVERSATION_NOT_FOUND: 'trace:useSessionTrace.unableToLoadMessagesForThisSession',
  OPENAI_RATE_LIMITED: 'chat:assistantMessage.currentRequestForModelServiceIsToo',
  DAEMON_REQUEST_FAILED: 'app:workspace.localServiceIsNotConnected',
  RUNTIME_UNAVAILABLE: 'app:homeRoute.thereIsCurrentlyNoAvailableRuntimeComplete',
  PROVIDER_PROFILE_NOT_FOUND: 'app:homeRoute.selectConfiguredApiProviderInSettingsFirst',
  CANCELLED: 'chat:conversationMenu.canceled',
  MEDIA_CANCELLED: 'chat:conversationMenu.canceled',
  CANVAS_VERSION_CONFLICT: 'canvas:useCanvasProposals.sharedCanvasHasBeenUpdatedThisModification',
} as const satisfies Record<string, StaticTranslationKey>;

export function errorCodeMessage (code: string): string {
  const key = Object.hasOwn(ERROR_KEYS, code) ? ERROR_KEYS[code as keyof typeof ERROR_KEYS] : 'common:error.unknown';

  return `${t(key)} [${code}]`;
}

const MEDIA_STATUS_KEYS = {
  queued: 'chat:conversationMenu.queuingUp',
  running: 'chat:conversationMenu.inProgress',
  done: 'chat:conversationMenu.completed',
  failed: 'chat:conversationMenu.failure',
  interrupted: 'trace:timelineBuilder.interrupted',
  cancelled: 'chat:conversationMenu.canceled',
} as const satisfies Record<MediaTaskStatus, StaticTranslationKey>;

export function mediaStatusMessage (status: MediaTaskStatus, translate: Translate): string {
  return translate(MEDIA_STATUS_KEYS[status] ?? 'common:error.unknown');
}
