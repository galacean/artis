import { translate as t, useLocale } from '../shared/i18n/react';
import { ProductBrandImage } from '../components/product-brand-image';
import { Icon } from '../components/icon';
import './app-bootstrap-state.css';

type AppBootstrapStateProps =
  | { status: 'loading' }
  | { status: 'error'; message: string; onRetry: () => void }

export function AppBootstrapState (props: AppBootstrapStateProps): React.JSX.Element {
  useLocale();
  if (props.status === 'loading') {
    return (
      <main className='app-bootstrap' aria-live='polite'>
        <ProductBrandImage variant='mark' alt='' />
        <span>{t('app:appBootstrapState.openingWorkspace')}</span>
      </main>
    );
  }

  return (
    <main className='app-bootstrap is-error'>
      <Icon name='exclamation' />
      <strong>{t('app:appBootstrapState.unableToOpenWorkspace')}</strong>
      <span>{props.message}</span>
      <button type='button' onClick={props.onRetry}>
        <Icon name='reload' />{t('app:appBootstrapState.tryAgain')}</button>
    </main>
  );
}
