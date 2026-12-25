import { useRef, useState } from 'react';
import { translate as t, useDisplayMessage, localizedMessage, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';

export function RegenerateAssetButton ({ name, disabled = false, onRegenerate }: { name: string; disabled?: boolean; onRegenerate: () => Promise<void> }): React.JSX.Element {
  useLocale();
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useDisplayMessage();
  const regenerate = async (): Promise<void> => {
    if (disabled || pendingRef.current) {
      return;
    }
    pendingRef.current = true;
    setPending(true);
    setError(undefined);
    try {
      await onRegenerate();
    } catch (caught) {
      setError(caught instanceof Error ? caught : localizedMessage('chat:regenerateAssetButton.regenerationFailedTryAgain'));
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  return <span className='asset-regenerate-control'>
    <button type='button' className='asset-regenerate-button' data-tooltip={t('chat:regenerateAssetButton.regenerate')} data-tooltip-pos='top' aria-label={t('chat:regenerateAssetButton.regenerate2', { value1: name })} disabled={disabled || pending} onClick={() => { void regenerate(); }}><Icon name={pending ? 'spinner' : 'reload'} /></button>
    {error && <span className='asset-regenerate-error' role='alert'>{error}</span>}
  </span>;
}
