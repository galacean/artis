import { useState, useSyncExternalStore } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { renderMessage } from './messages';
import type { DisplayMessage } from './messages';
import { getLocaleState, subscribeLocaleState } from './preference';
import { getLocale, i18n } from './instance';

export * from './index';
export { useMinuteClock } from './clock';

function subscribe (listener: () => void): () => void {
  i18n.on('languageChanged', listener);

  return () => { i18n.off('languageChanged', listener); };
}

/** Each subscribed component updates in place; no language key or remount. */
export function useLocale () {
  return useSyncExternalStore(subscribe, getLocale, () => 'zh-CN' as const);
}

export function useLocaleState () {
  return useSyncExternalStore(subscribeLocaleState, getLocaleState);
}

type OptionalMessage = DisplayMessage | undefined | null
export function useDisplayMessage (initial?: OptionalMessage): [string | undefined, Dispatch<SetStateAction<OptionalMessage>>] {
  useLocale();
  const [message, setMessage] = useState<OptionalMessage>(initial);
  const text = message == null ? undefined : renderMessage(message);

  return [text, setMessage];
}
