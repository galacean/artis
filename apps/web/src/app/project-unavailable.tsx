import { translate as t, useLocale } from '../shared/i18n/react';
import { Icon } from '../components/icon';
import { navigateFromAnchor } from './use-route';
import { homeHref } from './routes';

export type ProjectUnavailableReason = 'not-found' | 'deleted'

export function ProjectUnavailable ({ reason, blocking = false }: { reason: ProjectUnavailableReason; blocking?: boolean }): React.JSX.Element {
  useLocale();
  const message = reason === 'deleted' ? t('app:projectUnavailable.thisItemHasBeenDeleted') : t('app:projectUnavailable.thisItemCannotBeFound');
  const returnHome = (event: React.MouseEvent<HTMLAnchorElement>): void => navigateFromAnchor(event, { name: 'home' });

  if (blocking) {
    return (
      <div className='project-unavailable-overlay'>
        <section className='project-unavailable-dialog' role='alertdialog' aria-modal='true' aria-labelledby='project-unavailable-title' aria-describedby='project-unavailable-message'>
          <div className='project-unavailable-dialog-heading'>
            <Icon name='exclamation' />
            <strong id='project-unavailable-title'>{t('app:projectUnavailable.itemIsNotAvailable')}</strong>
          </div>
          <p id='project-unavailable-message'>{message}{t('app:projectUnavailable.unsavedContentCannotBeRestored')}</p>
          <a className='text-link' href={homeHref()} onClick={returnHome}><Icon name='arrow-left' />{t('app:brandMenu.returnToHomePage')}</a>
        </section>
      </div>
    );
  }

  return (
    <main className='app-bootstrap is-error'>
      <div className='app-bootstrap-error-heading'>
        <Icon name='exclamation' />
        <strong>{t('app:projectUnavailable.itemIsNotAvailable')}</strong>
      </div>
      <span>{message}</span>
      <a className='text-link' href={homeHref()} onClick={returnHome}>
        <Icon name='arrow-left' />{t('app:brandMenu.returnToHomePage')}</a>
    </main>
  );
}
