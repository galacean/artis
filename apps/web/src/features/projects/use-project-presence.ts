import { useEffect, useRef, useState } from 'react';
import { clearPendingLaunch } from '../session';
import { forgetProject } from './project-preferences';
import { subscribeProjectGone } from '../../shared/project-gone';
import { subscribeProjectEvents } from './project-events';

export type ProjectPresence = 'present' | 'gone'

export function useProjectPresence (projectId: string): ProjectPresence {
  const [presence, setPresence] = useState<ProjectPresence>('present');
  const presenceRef = useRef<ProjectPresence>('present');

  useEffect(() => {
    const markGone = (goneProjectId: string): void => {
      if (goneProjectId !== projectId || presenceRef.current === 'gone') {
        return;
      }
      presenceRef.current = 'gone';
      clearPendingLaunch(projectId);
      forgetProject(projectId);
      setPresence('gone');
    };
    const unsubscribeGone = subscribeProjectGone(projectId => markGone(projectId));
    const unsubscribeEvents = subscribeProjectEvents(event => {
      if (event.type === 'deleted') {
        markGone(event.projectId);
      }
    });

    return () => {
      unsubscribeGone();
      unsubscribeEvents();
    };
  }, [projectId]);

  return presence;
}
