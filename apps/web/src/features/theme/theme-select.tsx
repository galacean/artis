import { translate as t, useLocale } from '../../shared/i18n/react';
import { FieldSelect } from '../../components/ui';
import { setTheme } from './theme-store';
import { isThemePreference } from '../../shared/preferences-theme';
import { useThemePreference } from './use-theme';

const THEME_OPTIONS = [{ value: 'system', labelKey: 'common:locale.followSystem' }, { value: 'light', labelKey: 'settings:themeSelect.bright' }, { value: 'dark', labelKey: 'settings:themeSelect.dark' }] as const;

export function ThemeSelect ({ size = 'md' }: { size?: 'sm' | 'md' }): React.JSX.Element {
  useLocale();
  const theme = useThemePreference();

  return <FieldSelect ariaLabel={t('settings:generalSettings.interfaceTheme')} size={size} value={theme} options={THEME_OPTIONS.map(({ labelKey, ...option }) => ({ ...option, label: t(labelKey) }))} onChange={value => {
    if (isThemePreference(value)) {
      setTheme(value);
    }
  }} />;
}
