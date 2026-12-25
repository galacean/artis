import { FieldSelect } from '../../components/ui';
import { translate as t, SUPPORTED_LOCALES, isLocalePreference, useLocale, useLocaleState } from '../../shared/i18n/react';
import { setLocalePreference } from '../../shared/i18n/preference';

export function LocaleSelect (): React.JSX.Element {
  useLocale();
  const state = useLocaleState();
  const options = [{ value: 'system', label: t('common:locale.followSystem') }, ...SUPPORTED_LOCALES.map(locale => ({ value: locale.id, label: locale.nativeName, lang: locale.id }))];

  return <FieldSelect ariaLabel={t('settings:generalSettings.displayLanguage')} value={state.preference} options={options} onChange={value => {
    if (isLocalePreference(value)) { void setLocalePreference(value); }
  }} />;
}
