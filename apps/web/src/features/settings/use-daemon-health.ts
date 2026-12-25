import { useCallback, useEffect, useRef, useState } from 'react';
import type { HealthResponse } from '@galacean/artis-app-protocol';
import { useDisplayMessage, localizedMessage } from '../../shared/i18n/react';
import { AppClient } from '../../shared/api/app-client';

export type DaemonHealthState = {
  health?: HealthResponse;
  loading: boolean;
  error?: string;
  refresh: () => Promise<void>;
}

const client = new AppClient();

export function useDaemonHealth (enabled: boolean): DaemonHealthState {
  const controllerRef = useRef<AbortController | undefined>(undefined);
  const [health, setHealth] = useState<HealthResponse>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useDisplayMessage();

  const refresh = useCallback(async (): Promise<void> => {
    controllerRef.current?.abort();
    const controller = new AbortController();

    controllerRef.current = controller;
    setLoading(true);
    setError(undefined);
    try {
      const response = await client.getHealth(controller.signal);

      if (!controller.signal.aborted) {
        setHealth(response);
        if (response.runtimes.some(runtime => runtime.detecting)) {
          void client.getRuntimes(controller.signal).then(discovery => {
            if (!controller.signal.aborted) { setHealth({ ...response, runtimes: discovery.runtimes }); }
          }).catch(() => { /* Health remains valid if Agent discovery fails. */ });
        }
      }
    } catch (caught) {
      if (!controller.signal.aborted) {
        setError(caught instanceof Error ? caught : localizedMessage('settings:useDaemonHealth.unableToReadNativeServiceStatus'));
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (enabled) {
      void refresh();
    } else {
      controllerRef.current?.abort();
    }

    return () => controllerRef.current?.abort();
  }, [enabled, refresh]);

  return { health, loading, error, refresh };
}
