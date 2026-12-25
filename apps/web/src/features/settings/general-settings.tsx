import { useEffect, useRef, useState } from 'react';
import { LocaleSelect } from './locale-select';
import { translate as t, useDisplayMessage, localizedMessage, useLocale } from '../../shared/i18n/react';
import { ThemeSelect } from '../theme/theme-select';
import { Icon } from '../../components/icon';
import { FieldSelect, Switch } from '../../components/ui';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '../../shared/preferences-schema';
import type { NotificationSoundId } from '../../shared/preferences-schema';
import { readBrowserPreferences, writeBrowserPreferences } from '../../shared/preferences-store';
import type { DaemonHealthState } from './use-daemon-health';
import { NOTIFICATION_SOUNDS, playNotificationSound } from './notification-sounds';
import { requestDesktopNotificationPermission, showDesktopNotification } from './notifications';
import { PathPill, SettingsCard, SettingsGroup, SettingsRow } from './settings-card';

function SoundRow ({ title, soundId, onChange }: { title: string; soundId: NotificationSoundId; onChange: (id: NotificationSoundId) => void }): React.JSX.Element {
  useLocale();
  const SOUND_OPTIONS = NOTIFICATION_SOUNDS.map(sound => ({ value: sound.id, label: t(sound.labelKey) }));

  return (
    <SettingsRow title={title} field>
      <FieldSelect ariaLabel={title} size='md' value={soundId} options={SOUND_OPTIONS} onChange={value => onChange(value as NotificationSoundId)} />
      <button type='button' className='settings-icon-button' aria-label={t('settings:generalSettings.audition', { value1: title })} data-tooltip={t('settings:generalSettings.audition', { value1: title })} data-tooltip-pos='top' onClick={() => { playNotificationSound(soundId); }}><Icon name='play-circle' size={16} /></button>
    </SettingsRow>
  );
}

export function GeneralSettings ({ health }: { health: DaemonHealthState }): React.JSX.Element {
  useLocale();
  const [preferences, setPreferences] = useState(() => readBrowserPreferences().notifications ?? DEFAULT_NOTIFICATION_PREFERENCES);
  const [permission, setPermission] = useState<NotificationPermission>(() => typeof Notification === 'undefined' ? 'denied' : Notification.permission);
  const [notificationMessage, setNotificationMessage] = useDisplayMessage();
  const [pathMessage, setPathMessage] = useDisplayMessage();
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<number>(undefined);
  const dataDirectory = health.health?.environment?.dataDirectory ?? '';

  useEffect(() => () => window.clearTimeout(copiedTimerRef.current), []);

  const update = (patch: Partial<typeof preferences>): void => {
    const next = { ...preferences, ...patch };

    setPreferences(next);
    writeBrowserPreferences({ notifications: next });
  };
  const enableDesktopNotifications = async (enabled: boolean): Promise<void> => {
    if (!enabled) {
      update({ desktop: false });
      setNotificationMessage(undefined);

      return;
    }
    const nextPermission = await requestDesktopNotificationPermission();

    setPermission(nextPermission);
    if (nextPermission === 'granted') {
      update({ desktop: true });
      setNotificationMessage(undefined);
    } else {
      update({ desktop: false });
      setNotificationMessage(localizedMessage('settings:generalSettings.browserHasNotGrantedDesktopNotificationPermission'));
    }
  };
  const copyPath = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(dataDirectory);
      setCopied(true);
      setPathMessage(undefined);
      window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setPathMessage(localizedMessage('settings:generalSettings.unableToCopyProjectDirectoryPath'));
    }
  };
  const testNotification = (): void => {
    if (!preferences.desktop) {
      setNotificationMessage(localizedMessage('settings:generalSettings.desktopNotificationsHaveBeenTurnedOffTurn'));

      return;
    }
    const sent = showDesktopNotification(t('settings:generalSettings.artisNotificationTest'), t('settings:generalSettings.desktopNotificationsAreTurnedOn'));

    setNotificationMessage(sent ? localizedMessage('settings:generalSettings.testNotificationHasBeenSent') : localizedMessage('settings:generalSettings.desktopNotificationsAreCurrentlyUnavailable'));
  };

  return (
    <div className='settings-body settings-general'>
      <SettingsGroup title={t('settings:generalSettings.appearance')} description={t('settings:generalSettings.selectColorMatchingOfApplicationInterface')}>
        <SettingsCard>
          <SettingsRow title={t('settings:generalSettings.interfaceTheme')} field><ThemeSelect /></SettingsRow>
        </SettingsCard>
      </SettingsGroup>
      <SettingsGroup title={t('settings:generalSettings.language')} description={t('settings:generalSettings.currentInterfaceLanguage')}>
        <SettingsCard>
          <SettingsRow title={t('settings:generalSettings.displayLanguage')} field><LocaleSelect /></SettingsRow>
        </SettingsCard>
      </SettingsGroup>
      <SettingsGroup title={t('settings:generalSettings.completionPrompt')} description={t('settings:generalSettings.promptModeAfterTaskCompletion')}>
        <SettingsCard>
          <SettingsRow title={t('settings:generalSettings.completePromptTone')} description={t('settings:generalSettings.playPromptSoundWhenTaskIsSuccessful')}>
            <Switch ariaLabel={t('settings:generalSettings.completePromptTone')} checked={preferences.completionSound} onChange={checked => update({ completionSound: checked })} />
          </SettingsRow>
          <SoundRow title={t('settings:generalSettings.successSound')} soundId={preferences.successSound} onChange={successSound => update({ successSound })} />
          <SoundRow title={t('settings:generalSettings.failureSound')} soundId={preferences.failureSound} onChange={failureSound => update({ failureSound })} />
          <SettingsRow title={t('settings:generalSettings.desktopNotification')} description={permission === 'granted' ? t('settings:generalSettings.browserPermissionHasBeenGranted') : t('settings:generalSettings.browserNotificationPermissionIsRequired')}>
            {notificationMessage && <span className='settings-inline-message settings-notification-message' role='status' title={notificationMessage}>{notificationMessage}</span>}
            <span className='settings-tooltip-anchor' data-tooltip={permission !== 'granted' ? t('settings:generalSettings.grantDesktopNotificationPermissionFirst') : preferences.desktop ? t('settings:generalSettings.sendDesktopNotificationTest') : t('settings:generalSettings.turnOnDesktopNotificationsFirst')} data-tooltip-pos='top'>
              <button type='button' className='settings-icon-button' aria-label={t('settings:generalSettings.testNotification')} disabled={permission !== 'granted'} onClick={testNotification}><Icon name='send' size={16} /></button>
            </span>
            <Switch ariaLabel={t('settings:generalSettings.desktopNotification')} checked={preferences.desktop} onChange={checked => { void enableDesktopNotifications(checked); }} />
          </SettingsRow>
        </SettingsCard>
      </SettingsGroup>
      <SettingsGroup title={t('settings:generalSettings.projectLocation')} description={t('settings:generalSettings.localProjectDataStorageDirectory')}>
        <SettingsCard>
          <SettingsRow title={t('settings:generalSettings.storageDirectory')} description={t('settings:generalSettings.savingLocationOfProjectAndCanvasData')}>
            <PathPill value={dataDirectory} copied={copied} onCopy={() => { void copyPath(); }} />
          </SettingsRow>
        </SettingsCard>
        {(pathMessage || health.error) && <p className='settings-inline-message is-error' role='alert' title={pathMessage ?? health.error}>{pathMessage ?? health.error}</p>}
      </SettingsGroup>
    </div>
  );
}
