import type { StaticTranslationKey } from '../../shared/i18n';
import type { NotificationSoundId } from '../../shared/preferences-schema';

export const NOTIFICATION_SOUNDS = [
  { id: 'soft', labelKey: 'settings:notificationSounds.softPromptTone', frequency: 660, duration: 0.16 },
  { id: 'bright', labelKey: 'settings:notificationSounds.clearPromptTone', frequency: 880, duration: 0.13 },
  { id: 'warm', labelKey: 'settings:notificationSounds.warmPromptSound', frequency: 523, duration: 0.2 },
] as const satisfies readonly { id: NotificationSoundId; labelKey: StaticTranslationKey; frequency: number; duration: number }[];

export function playNotificationSound (soundId: NotificationSoundId): boolean {
  if (typeof AudioContext === 'undefined') {
    return false;
  }
  const sound = NOTIFICATION_SOUNDS.find(item => item.id === soundId)!;
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const now = context.currentTime;

  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(sound.frequency, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.12, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + sound.duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.onended = () => {
    void context.close();
  };
  oscillator.start(now);
  oscillator.stop(now + sound.duration);

  return true;
}
