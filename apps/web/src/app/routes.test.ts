import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatRoute, homeHref, parseRoute, projectHref } from './routes';

describe('app routes', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('keeps all navigation inside the Pages App directory', () => {
    vi.stubEnv('BASE_URL', '/artis/app/');
    expect(homeHref()).toBe('/artis/app/');
    expect(projectHref('project 1')).toBe('/artis/app/?project=project+1');
  });

  it('parses the home route and project query', () => {
    expect(parseRoute('')).toEqual({ name: 'home' });
    expect(parseRoute('?project=project-1')).toEqual({ name: 'project', projectId: 'project-1' });
    expect(parseRoute('?project=')).toEqual({ name: 'home' });
  });

  it('formats route hrefs with encoded project ids', () => {
    expect(homeHref()).toBe('/');
    expect(projectHref('project 1')).toBe('/?project=project+1');
    expect(formatRoute({ name: 'project', projectId: 'project-1' })).toBe('/?project=project-1');
  });
});
