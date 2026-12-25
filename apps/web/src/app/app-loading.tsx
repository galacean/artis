import { useEffect, useState } from 'react';
import { ProductBrandImage } from '../components/product-brand-image';
import { translate as t, useLocale } from '../shared/i18n/react';
import './app-bootstrap-state.css';

/** A short load completes without flashing a status message; slow loads stay centered. */
export function AppLoading({ message, overlay = false }: { message?: string; overlay?: boolean }): React.JSX.Element {
  useLocale();
  const [visible, setVisible] = useState(false);
  const label = message ?? t('app:workspace.loading');

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 150);

    return () => clearTimeout(timer);
  }, []);

  return <div className={`app-bootstrap app-loading${overlay ? ' is-overlay' : ''}`} role='status' aria-live='polite' aria-busy='true' aria-label={label}>
    {visible && <><ProductBrandImage variant='mark' alt='' /><span>{label}</span></>}
  </div>;
}
