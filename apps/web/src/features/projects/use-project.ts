import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProjectRecord } from '@galacean/artis-app-protocol';
import { AppClient } from '../../shared/api/app-client';
import { publishProjectEvent, subscribeProjectEvents } from './project-events';

const client = new AppClient();

export function useProject (projectId: string, initialProject?: ProjectRecord): { project?: ProjectRecord; refresh: () => Promise<void>; rename: (title: string) => Promise<ProjectRecord> } {
  const requestRef = useRef(0);
  const mountedRef = useRef(false);
  const [project, setProject] = useState<ProjectRecord | undefined>(() => initialProject?.id === projectId ? initialProject : undefined);

  const refresh = useCallback(async (): Promise<void> => {
    const request = ++requestRef.current;

    try {
      const response = await client.getProjects();

      if (mountedRef.current && request === requestRef.current) {
        setProject(response.projects.find(item => item.id === projectId));
      }
    } catch {
      if (mountedRef.current && request === requestRef.current) {
        setProject(undefined);
      }
    }
  }, [projectId]);

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = subscribeProjectEvents(event => {
      if (event.type === 'changed' && (!event.projectId || event.projectId === projectId)) {
        void refresh();
      }
    });

    void refresh();

    return () => {
      mountedRef.current = false;
      requestRef.current += 1;
      unsubscribe();
    };
  }, [projectId, refresh]);

  return {
    project,
    refresh,
    rename: async title => {
      const response = await client.updateProject(projectId, title);

      setProject(response.project);
      publishProjectEvent({ type: 'changed', projectId });

      return response.project;
    },
  };
}
