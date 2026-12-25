import type { AgentRuntimeModelSelection } from '@galacean/artis-app-protocol';
import { isLocalePreference } from './i18n/locales';
import type { LocalePreference } from './i18n/locales';
import { isThemePreference, PREFERENCES_VERSION } from './preferences-theme';
import type { ThemePreference } from './preferences-theme';

export { PREFERENCES_KEY } from './preferences-theme';

export type BrowserPreferences = {
  version: typeof PREFERENCES_VERSION;
  theme?: ThemePreference;
  locale?: LocalePreference;
  homeSort?: 'updated' | 'created' | 'title';
  notifications?: NotificationPreferences;
  documentOpenWith?: Record<string, string>;
  runtimeId?: string;
  providerProfileByRuntime?: Record<string, string>;
  runtimeModelByRuntime?: Record<string, AgentRuntimeModelSelection>;
  activeConversationByProject?: Record<string, string>;
}

export type NotificationSoundId = 'soft' | 'bright' | 'warm'
export type NotificationPreferences = {
  completionSound: boolean;
  successSound: NotificationSoundId;
  failureSound: NotificationSoundId;
  desktop: boolean;
}
export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  completionSound: false,
  successSound: 'soft',
  failureSound: 'warm',
  desktop: false,
};

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/;
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,255}$/;
const REASONING_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const NOTIFICATION_SOUNDS = new Set<NotificationSoundId>(['soft', 'bright', 'warm']);

function idRecord (value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const entries = Object.entries(value as Record<string, unknown>).filter(([key, item]) => ID.test(key) && typeof item === 'string' && ID.test(item)) as [string, string][];

  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function documentOpenWithRecord (value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) { return undefined; }
  const validKey = /^(?:\.[a-z0-9_-]+|[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+)$/;
  const entries = Object.entries(value).filter(([key, id]) =>
    key.length <= 128 && validKey.test(key) && typeof id === 'string' && (id === ':attachment' || ID.test(id)));

  return entries.length ? Object.fromEntries(entries) : undefined;
}

function runtimeModelRecord (value: unknown): Record<string, AgentRuntimeModelSelection> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const entries = Object.entries(value as Record<string, unknown>).flatMap(([runtimeId, item]) => {
    if (!ID.test(runtimeId) || !item || typeof item !== 'object' || Array.isArray(item)) {
      return [];
    }
    const record = item as Record<string, unknown>;
    const model = typeof record.model === 'string' && MODEL_ID.test(record.model) ? record.model : undefined;
    const reasoning = typeof record.reasoning === 'string' && REASONING_ID.test(record.reasoning) ? record.reasoning : undefined;

    return model || reasoning ? [[runtimeId, { ...(model ? { model } : {}), ...(reasoning ? { reasoning } : {}) }] as const] : [];
  });

  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function notificationPreferences (value: unknown): NotificationPreferences | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;

  if (typeof record.completionSound !== 'boolean' || typeof record.desktop !== 'boolean' ||
      typeof record.successSound !== 'string' || !NOTIFICATION_SOUNDS.has(record.successSound as NotificationSoundId) ||
      typeof record.failureSound !== 'string' || !NOTIFICATION_SOUNDS.has(record.failureSound as NotificationSoundId)) {
    return undefined;
  }

  return {
    completionSound: record.completionSound,
    desktop: record.desktop,
    successSound: record.successSound as NotificationSoundId,
    failureSound: record.failureSound as NotificationSoundId,
  };
}

export function parseBrowserPreferences (raw: string | null): BrowserPreferences {
  if (!raw) {
    return { version: PREFERENCES_VERSION };
  }
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;

    if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== PREFERENCES_VERSION) {
      return { version: PREFERENCES_VERSION };
    }

    const theme = isThemePreference(value.theme) ? value.theme : undefined;
    const notifications = notificationPreferences(value.notifications);
    const documentOpenWith = documentOpenWithRecord(value.documentOpenWith);
    const providerProfileByRuntime = idRecord(value.providerProfileByRuntime);
    const runtimeModelByRuntime = runtimeModelRecord(value.runtimeModelByRuntime);
    const activeConversationByProject = idRecord(value.activeConversationByProject);

    return {
      version: PREFERENCES_VERSION,
      ...(theme ? { theme } : {}),
      ...(isLocalePreference(value.locale) ? { locale: value.locale } : {}),
      ...(value.homeSort === 'updated' || value.homeSort === 'created' || value.homeSort === 'title' ? { homeSort: value.homeSort } : {}),
      ...(notifications ? { notifications } : {}),
      ...(documentOpenWith ? { documentOpenWith } : {}),
      ...(typeof value.runtimeId === 'string' && ID.test(value.runtimeId) ? { runtimeId: value.runtimeId } : {}),
      ...(providerProfileByRuntime ? { providerProfileByRuntime } : {}),
      ...(runtimeModelByRuntime ? { runtimeModelByRuntime } : {}),
      ...(activeConversationByProject ? { activeConversationByProject } : {}),
    };
  } catch {
    return { version: PREFERENCES_VERSION };
  }
}
