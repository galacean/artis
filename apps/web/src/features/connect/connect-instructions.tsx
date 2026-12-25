import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/icon';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { connectLaunchCommand } from './launch-command';

export function ConnectInstructions(): React.JSX.Element {
  const locale = useLocale();
  const command = connectLaunchCommand(window.location.href, __ARTIS_CONNECT_TAG__);
  const [result, setResult] = useState<'idle' | 'copied' | 'manual'>('idle');
  const code = useRef<HTMLElement>(null);

  useEffect(() => {
    if (result !== 'copied') { return; }
    const timer = window.setTimeout(() => setResult('idle'), 2000);

    return () => window.clearTimeout(timer);
  }, [result]);

  async function copyCommand(): Promise<void> {
    try {
      await navigator.clipboard.writeText(command);
      setResult('copied');
    } catch {
      setResult('manual');
      if (code.current) { window.getSelection()?.selectAllChildren(code.current); }
    }
  }

  return <div className='connect-instructions'>
    <p className='connect-command-label'>{__ARTIS_CONNECT_TAG__ ? t('app:connect.setupCommand') : t('app:connect.sourceCommand')}</p>
    <div className='connect-terminal'>
      <pre className='connect-command' dir='ltr'><code ref={code}>{command}</code></pre>
      <button type='button' className='primary-button' onClick={() => { void copyCommand(); }}>
        <Icon name={result === 'copied' ? 'check' : 'copy'} size={15} />
        <span aria-live='polite'>{result === 'copied' ? t('app:connect.copied') : t('app:connect.copy')}</span>
      </button>
    </div>
    {result === 'manual' && <p className='connect-copy-error' role='alert'>{t('app:connect.copyFailed')}</p>}
    <p className='connect-requirements'>{t('app:connect.requirements')}</p>
    {import.meta.env.VITE_ARTIS_CONNECT_REQUIRED === 'true' && <a className='text-link' target='_blank' rel='noreferrer'
      href={new URL(`../${locale}/manual/artis-connect/`, window.location.href).href}>
      {t('app:connect.setupHelp')} <Icon name='link-out' size={14} />
    </a>}
  </div>;
}
