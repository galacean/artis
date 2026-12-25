import { useEffect, useRef } from 'react';
import type { NotificationPreferences } from '../../shared/preferences-schema';
import { notifyRunTerminal } from './notifications';

export function useRunNotifications (state: string, preferences: NotificationPreferences): void {
  const previousStateRef = useRef(state);

  useEffect(() => {
    if (state !== previousStateRef.current && (state === 'completed' || state === 'failed')) {
      notifyRunTerminal(state, preferences);
    }
    previousStateRef.current = state;
  }, [preferences, state]);
}
