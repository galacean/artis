import type { ReactNode } from 'react';

type AppHeaderProps = {
  leading: ReactNode;
  title?: ReactNode;
  actions: ReactNode;
}

export function AppHeader ({ leading, title, actions }: AppHeaderProps): React.JSX.Element {
  return (
    <header className={`app-header${title == null ? ' is-simple' : ''}`}>
      <div className='header-leading'>{leading}</div>
      {title != null && <div className='document-title'>{title}</div>}
      <div className='header-actions'>{actions}</div>
    </header>
  );
}
