import { translate as t } from '../../shared/i18n';
import type { NotificationPreferences } from '../../shared/preferences-schema';
import { playNotificationSound } from './notification-sounds';

export type RunNotificationOutcome = 'completed' | 'failed'

export function requestDesktopNotificationPermission (): Promise<NotificationPermission> {
  if (typeof Notification === 'undefined') {
    return Promise.resolve('denied');
  }

  return Notification.requestPermission();
}

export function showDesktopNotification (title: string, body: string): boolean {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return false;
  }
  new Notification(title, { body });

  return true;
}

export function notifyRunTerminal (outcome: RunNotificationOutcome, preferences: NotificationPreferences): void {
  if (preferences.completionSound) {
    playNotificationSound(outcome === 'completed' ? preferences.successSound : preferences.failureSound);
  }
  if (preferences.desktop) {
    showDesktopNotification(outcome === 'completed' ? t('settings:notifications.taskCompleted') : t('settings:notifications.taskExecutionFailed'), outcome === 'completed' ? t('settings:notifications.creationTaskHasBeenCompleted') : t('settings:notifications.creationTaskCouldNotBeCompleted'));
  }
}
