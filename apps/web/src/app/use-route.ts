import { useEffect, useState } from 'react';
import { formatRoute, parseRoute } from './routes';
import type { AppRoute } from './routes';

export function navigate (route: AppRoute): void {
  window.history.pushState(null, '', formatRoute(route));
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function navigateFromAnchor (event: React.MouseEvent<HTMLAnchorElement>, route: AppRoute): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  event.preventDefault();
  navigate(route);
}

export function useRoute (): AppRoute {
  const [route, setRoute] = useState(() => parseRoute(window.location.search));

  useEffect(() => {
    const updateRoute = (): void => {
      setRoute(parseRoute(window.location.search));
    };

    window.addEventListener('popstate', updateRoute);

    return () => {
      window.removeEventListener('popstate', updateRoute);
    };
  }, []);

  return route;
}
