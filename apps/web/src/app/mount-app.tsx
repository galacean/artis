import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { initializeTheme } from '../features/theme/theme-store';
import { initializeLocale } from '../shared/i18n/preference';
import { AppI18nProvider } from './app-i18n-provider';
import { loadFonts } from '../shared/load-fonts';

export function mountApp (page: ReactNode, title: string, hot: ImportMeta['hot']): void {
  loadFonts();
  const disposeTheme = initializeTheme();

  hot?.dispose(disposeTheme);
  const root = document.getElementById('root');

  if (!root) {
    throw new Error(`${title} root element was not found.`);
  }
  void initializeLocale().then(dispose => {
    hot?.dispose(dispose);
    createRoot(root).render(<AppI18nProvider>{page}</AppI18nProvider>);
  });
}
