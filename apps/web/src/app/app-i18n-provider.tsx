import { useLayoutEffect } from 'react';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { productConfig } from 'virtual:product-config';
import { retryLocale } from '../shared/i18n/preference';
import { i18n, translate as t, useLocale, useLocaleState } from '../shared/i18n/react';

export function AppI18nProvider ({ children }: { children: ReactNode }): React.JSX.Element {
  const locale = useLocale();
  const state = useLocaleState();

  useLayoutEffect(() => {
    document.title = window.location.pathname.endsWith('session-trace.html') ? t('common:trace.title', { brand: productConfig.brand.title }) : productConfig.brand.title;
  }, [locale]);

  return (
    <I18nextProvider i18n={i18n}>
      {state.failed && (
        <div className='locale-load-error' role='alert'>
          {t('common:locale.loadFailed')} <button type='button' onClick={retryLocale}>{t('common:locale.retry')}</button>
        </div>
      )}
      {children}
    </I18nextProvider>
  );
}
