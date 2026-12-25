import { lazy, Suspense, useEffect } from 'react';
import { PluginProvider } from '../shared/plugin-provider';
import { renderRoute } from './routes';
import { syncOpenWith } from '../features/code-workspace/document-open-with';
import { useRoute } from './use-route';
import { HomeRoute } from './home-route';
import { AppBootstrapState } from './app-bootstrap-state';

const WorkspaceRoute = lazy(async () => ({ default: (await import('./workspace-route')).WorkspaceRoute }));

export function App (): React.JSX.Element {
  const route = useRoute();

  useEffect(syncOpenWith, []);

  return <PluginProvider projectId={route.name === 'project' ? route.projectId : undefined}>{renderRoute(route, {
    home: () => <HomeRoute />,
    project: projectId => <Suspense fallback={<AppBootstrapState status='loading' />}><WorkspaceRoute key={projectId} projectId={projectId} /></Suspense>,
  })}</PluginProvider>;
}
