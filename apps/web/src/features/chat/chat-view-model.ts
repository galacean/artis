import { formatDate, fixedTranslator } from '../../shared/i18n';
import type { SupportedLocale } from '../../shared/i18n';
export function chatTimeLabel (value: string, locale: SupportedLocale): string {
  return formatDate(value, { hour: '2-digit', minute: '2-digit' }, locale);
}
export function chatDateLabel (value: string, locale: SupportedLocale, now = new Date()): string {
  const date = new Date(value);

  if (date.toDateString() === now.toDateString()) { return fixedTranslator(locale)('chat:chatViewModel.today'); }

  return formatDate(date, { month: 'short', day: 'numeric' }, locale);
}
