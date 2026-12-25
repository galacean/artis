import { useEffect, useState } from 'react';
import { translate as t, useLocale } from '../shared/i18n/react';
import { readBrowserPreferences, writeBrowserPreferences } from '../shared/preferences-store';
import { AppClient } from '../shared/api/app-client';
import { AppBootstrapState } from './app-bootstrap-state';
import { ProjectUnavailable } from './project-unavailable';
import { Workspace } from './workspace';
import type { ReadyWorkspace } from './workspace';

type WorkspaceRouteState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'not-found' }
  | { status: 'ready'; workspace: ReadyWorkspace }

const client = new AppClient();

export function WorkspaceRoute ({ projectId }: { projectId: string }): React.JSX.Element {
  useLocale();
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<WorkspaceRouteState>({ status: 'loading' });

  useEffect(() => {
    let disposed = false;

    setState({ status: 'loading' });
    void (async () => {
      const projects = (await client.getProjects()).projects;
      const project = projects.find(item => item.id === projectId);

      if (!project) {
        if (!disposed) {
          setState({ status: 'not-found' });
        }

        return;
      }
      const [storedCanvas, conversationResponse] = await Promise.all([client.getCanvas<import('@galacean/artis').ItemSchema>(project.id), client.getConversations(project.id)]);
      let conversations = conversationResponse.conversations;

      if (conversations.length === 0) {
        conversations = [(await client.createConversation(project.id, { titleSource: 'default', title: '' })).conversation];
      }
      const preferences = readBrowserPreferences();
      const preferredConversationId = preferences.activeConversationByProject?.[project.id];
      const conversation = conversations.find(item => item.id === preferredConversationId) ?? conversations[0];

      writeBrowserPreferences({ activeConversationByProject: { ...preferences.activeConversationByProject, [project.id]: conversation.id } });
      if (!disposed) {
        setState({
          status: 'ready',
          workspace: {
            project,
            conversation,
            conversations,
            canvas: storedCanvas,
          },
        });
      }
    })().catch((caught: unknown) => {
      if (!disposed) {
        setState({ status: 'error', message: caught instanceof Error ? caught.message : t('app:workspaceRoute.unableToOpenWorkspace') });
      }
    });

    return () => {
      disposed = true;
    };
  }, [projectId, retryKey]);

  if (state.status === 'loading') {
    return <AppBootstrapState status='loading' />;
  }
  if (state.status === 'error') {
    return <AppBootstrapState status='error' message={state.message} onRetry={() => {
      setRetryKey(value => value + 1);
    }} />;
  }
  if (state.status === 'not-found') {
    return <ProjectUnavailable reason='not-found' />;
  }

  return <Workspace key={projectId} initial={state.workspace} />;
}
