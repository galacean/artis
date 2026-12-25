import { useEffect, useRef } from 'react';
import { takePendingLaunch } from './pending-launch';
import type { PendingLaunch } from './pending-launch';

export function usePendingLaunch (projectId: string, ready: boolean, send: (launch: PendingLaunch) => Promise<void>): void {
  const consumedRef = useRef(false);

  useEffect(() => {
    if (!ready || consumedRef.current) {
      return;
    }
    const launch = takePendingLaunch(projectId);

    if (!launch) {
      return;
    }
    consumedRef.current = true;
    void send(launch).catch(() => undefined);
  }, [projectId, ready, send]);
}
