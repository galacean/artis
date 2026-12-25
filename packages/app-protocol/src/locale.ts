/** List of supported language identifiers for the application protocol. */
export const SUPPORTED_LOCALE_IDS = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'de', 'pt', 'es', 'fr', 'tr', 'ar', 'ru', 'uk', 'th'] as const;

/** The single language identifier accepted by the protocol. */
export type SupportedLocale = typeof SUPPORTED_LOCALE_IDS[number]
