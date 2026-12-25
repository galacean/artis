import type { SupportedLocale } from './locales';
const numbers = new Map<string, Intl.NumberFormat>();
const dates = new Map<string, Intl.DateTimeFormat>();
const collators = new Map<SupportedLocale, Intl.Collator>();

const relativeFormatters = new Map<SupportedLocale, Intl.RelativeTimeFormat>();
const relativeTimeUnits: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31536000], ['month', 2592000], ['day', 86400],
  ['hour', 3600], ['minute', 60], ['second', 1],
];

export function formatNumber (value: number, locale: SupportedLocale, options?: Intl.NumberFormatOptions): string {
  const key = locale + JSON.stringify(options ?? {});
  let formatter = numbers.get(key);

  if (!formatter) { formatter = new Intl.NumberFormat(locale, options); numbers.set(key, formatter); }

  return formatter.format(value);
}
export function formatDate (value: string | Date, options: Intl.DateTimeFormatOptions, locale: SupportedLocale): string {
  const key = locale + JSON.stringify(options);
  let formatter = dates.get(key);

  if (!formatter) { formatter = new Intl.DateTimeFormat(locale, { calendar: 'gregory', ...options }); dates.set(key, formatter); }
  const date = typeof value === 'string' ? new Date(value) : value;

  return Number.isFinite(date.getTime()) ? formatter.format(date) : '—';
}
export function compareNames (left: string, right: string, locale: SupportedLocale): number {
  let formatter = collators.get(locale);

  if (!formatter) { formatter = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' }); collators.set(locale, formatter); }

  return formatter.compare(left, right);
}
export function searchText (text: string, locale: SupportedLocale): string {
  return text.normalize('NFC').toLocaleLowerCase(locale);
}
export function relativeTime (iso: string, locale: SupportedLocale, now = Date.now()): string {
  const seconds = (Date.parse(iso) - now) / 1000;

  if (!Number.isFinite(seconds)) { return '—'; }
  const [unit, divisor] = relativeTimeUnits.find(([, size]) => Math.abs(seconds) >= size) ?? ['second', 1];

  let formatter = relativeFormatters.get(locale);

  if (!formatter) {
    formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    relativeFormatters.set(locale, formatter);
  }

  return formatter.format(Math.round(seconds / divisor), unit);
}
