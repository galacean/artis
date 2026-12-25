import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProjectRecord, TitleInput } from '@galacean/artis-app-protocol';
import { useDisplayMessage, localizedMessage } from '../../shared/i18n/react';
import { AppClient } from '../../shared/api/app-client';
import { clearPendingLaunch } from '../session';
import { forgetProject } from './project-preferences';
import { publishProjectEvent, subscribeProjectEvents } from './project-events';

const client = new AppClient();

export type ProjectListState = {
  projects: ProjectRecord[];
  loading: boolean;
  error?: string;
  refresh: () => Promise<void>;
  create: (input: TitleInput) => Promise<ProjectRecord>;
  rename: (projectId: string, title: string) => Promise<ProjectRecord>;
  remove: (projectId: string) => Promise<void>;
}

export function useProjectList (): ProjectListState {
  const requestRef = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const mountedRef = useRef(false);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useDisplayMessage();

  const refresh = useCallback(async function load(background = false): Promise<void> {
    const request = ++requestRef.current;

    window.clearTimeout(timer.current);
    if (!background) { setLoading(true); }
    try {
      const response = await client.getProjects();

      if (mountedRef.current && request === requestRef.current) {
        setProjects(response.projects);
        setError(undefined);
        if (response.examplesPending) {
          timer.current = window.setTimeout(() => { void load(true); }, 800);
        }
      }
    } catch (caught) {
      if (mountedRef.current && request === requestRef.current) {
        setError(caught instanceof Error ? caught : localizedMessage('projects:useProjectList.unableToLoadProject'));
      }
    } finally {
      if (mountedRef.current && request === requestRef.current) {
        setLoading(false);
      }
    }
  }, [setError]);

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = subscribeProjectEvents(() => {
      void refresh();
    });

    void refresh();

    const online = () => { void refresh(true); };

    window.addEventListener('online', online);

    return () => {
      window.removeEventListener('online', online);
      window.clearTimeout(timer.current);
      mountedRef.current = false;
      requestRef.current += 1;
      unsubscribe();
    };
  }, [refresh]);

  return {
    projects,
    loading,
    error,
    refresh,
    create: async input => {
      const response = await client.createProject(input);

      publishProjectEvent({ type: 'changed', projectId: response.project.id });

      return response.project;
    },
    rename: async (projectId, title) => {
      const response = await client.updateProject(projectId, title);

      publishProjectEvent({ type: 'changed', projectId });

      return response.project;
    },
    remove: async projectId => {
      await client.deleteProject(projectId);
      clearPendingLaunch(projectId);
      forgetProject(projectId);
      publishProjectEvent({ type: 'deleted', projectId });
    },
  };
}
