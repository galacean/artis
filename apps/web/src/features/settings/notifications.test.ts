import { afterEach, describe, expect, it, vi } from 'vitest';
import { playNotificationSound } from './notification-sounds';
import { notifyRunTerminal, requestDesktopNotificationPermission, showDesktopNotification } from './notifications';

class AudioContextMock {
  static instances: AudioContextMock[] = [];
  currentTime = 0;
  destination = {};
  oscillator = { type: '', frequency: { setValueAtTime: vi.fn() }, connect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null as (() => void) | null };
  gain = { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() };
  createOscillator = vi.fn(() => this.oscillator);
  createGain = vi.fn(() => this.gain);
  close = vi.fn(async () => {});

  constructor () {
    AudioContextMock.instances.push(this);
  }
}

class NotificationMock {
  static permission: NotificationPermission = 'granted';
  static requestPermission = vi.fn(async (): Promise<NotificationPermission> => 'granted');
  static created: { title: string; options?: NotificationOptions }[] = [];

  constructor (title: string, options?: NotificationOptions) {
    NotificationMock.created.push({ title, options });
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  AudioContextMock.instances = [];
  NotificationMock.created = [];
  NotificationMock.requestPermission.mockReset();
  NotificationMock.permission = 'granted';
});

describe('notification settings', () => {
  it('plays the registered sound with Web Audio', () => {
    vi.stubGlobal('AudioContext', AudioContextMock);

    expect(playNotificationSound('bright')).toBe(true);
    expect(AudioContextMock.instances[0]?.createOscillator).toHaveBeenCalledOnce();
    expect(AudioContextMock.instances[0]?.oscillator.frequency.setValueAtTime).toHaveBeenCalledWith(880, 0);
    expect(AudioContextMock.instances[0]?.close).not.toHaveBeenCalled();
    AudioContextMock.instances[0]?.oscillator.onended?.();
    expect(AudioContextMock.instances[0]?.close).toHaveBeenCalledOnce();
  });

  it('requests permission and only creates desktop notifications when granted', async () => {
    vi.stubGlobal('Notification', NotificationMock);

    await expect(requestDesktopNotificationPermission()).resolves.toBe('granted');
    expect(showDesktopNotification('Done', 'Ready')).toBe(true);
    expect(NotificationMock.created).toEqual([{ title: 'Done', options: { body: 'Ready' } }]);
    NotificationMock.permission = 'denied';
    expect(showDesktopNotification('Blocked', 'No')).toBe(false);
  });

  it.each(['completed', 'failed'] as const)('uses the selected sound and desktop state for %s', outcome => {
    vi.stubGlobal('AudioContext', AudioContextMock);
    vi.stubGlobal('Notification', NotificationMock);
    notifyRunTerminal(outcome, { completionSound: true, successSound: 'soft', failureSound: 'warm', desktop: true });

    expect(AudioContextMock.instances[0]?.createOscillator).toHaveBeenCalledOnce();
    expect(NotificationMock.created[0]?.title).toBe(outcome === 'completed' ? '任务已完成' : '任务运行失败');
  });
});
