import type { ReactNode } from 'react';
import { appPath } from '../shared/app-path';

export type AppRoute = { name: 'home' } | { name: 'project'; projectId: string }
export type RouteRenderers = { home: () => ReactNode; project: (projectId: string) => ReactNode }

export const ROUTES = {
  home: {
    parse: (_search: URLSearchParams): AppRoute => ({ name: 'home' }),
    format: (): string => appPath(),
    render: (renderers: RouteRenderers): ReactNode => renderers.home(),
  },
  project: {
    parse: (search: URLSearchParams): AppRoute | undefined => {
      const projectId = search.get('project');

      return projectId ? { name: 'project', projectId } : undefined;
    },
    format: (projectId: string): string => `${appPath()}?${new URLSearchParams({ project: projectId })}`,
    render: (renderers: RouteRenderers, projectId: string): ReactNode => renderers.project(projectId),
  },
} as const;

export function parseRoute (search: string): AppRoute {
  const params = new URLSearchParams(search);

  return ROUTES.project.parse(params) ?? ROUTES.home.parse(params);
}

export function formatRoute (route: AppRoute): string {
  return route.name === 'home' ? ROUTES.home.format() : ROUTES.project.format(route.projectId);
}

export function renderRoute (route: AppRoute, renderers: RouteRenderers): ReactNode {
  return route.name === 'home'
    ? ROUTES.home.render(renderers)
    : ROUTES.project.render(renderers, route.projectId);
}

export function homeHref (): string {
  return ROUTES.home.format();
}

export function projectHref (projectId: string): string {
  return ROUTES.project.format(projectId);
}
