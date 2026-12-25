import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';

export function RunRecoveryCard ({ message, onReconnect }: { message?: string; onReconnect: () => void }): React.JSX.Element {
  useLocale();

  return (
    <div className='run-recovery-card' role='alert'>
      <span className='run-recovery-icon' aria-hidden='true'><Icon name='cloud-server' /></span>
      <span className='run-recovery-meta'><strong>{t('chat:runRecoveryCard.connectionHasBeenInterrupted')}</strong><small>{message ?? t('chat:runRecoveryCard.currentProgressHasBeenRetainedAndCan')}</small></span>
      <button type='button' onClick={onReconnect}><Icon name='reload' />{t('chat:runRecoveryCard.reconnect')}</button>
    </div>
  );
}
