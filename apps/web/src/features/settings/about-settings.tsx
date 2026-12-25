import { useState } from 'react';
import { productConfig } from 'virtual:product-config';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { ProductBrandImage } from '../../components/product-brand-image';
import { ConfirmDialog } from '../../components/confirm-dialog';
import { Icon } from '../../components/icon';
import { clearBrowserPreferences } from '../../shared/preferences-store';
import type { DaemonHealthState } from './use-daemon-health';
import { PathPill, SettingsCard, SettingsGroup, SettingsRow, SettingsStat, StatusDot } from './settings-card';
import type { StatusTone } from './settings-card';

export function AboutSettings ({ health }: { health: DaemonHealthState }): React.JSX.Element {
  useLocale();
  const [confirmClear, setConfirmClear] = useState(false);
  const daemon = health.health;
  const storage = daemon?.storage;
  const connection: { tone: StatusTone; label: string } = health.loading
    ? { tone: 'idle', label: t('settings:aboutSettings.underDetection') }
    : daemon ? { tone: 'ok', label: t('settings:aboutSettings.connected') } : { tone: 'error', label: t('settings:aboutSettings.notConnected') };

  return (
    <div className='settings-body settings-about'>
      <div className='settings-product'>
        <ProductBrandImage className='settings-product-mark' variant='mark' alt='' />
        <div className='settings-product-copy'>
          <strong>{productConfig.brand.name}</strong>
          <span>Web {__APP_VERSION__}{daemon ? ` · daemon ${daemon.serviceVersion}` : ''}</span>
        </div>
        <div className='settings-product-actions'>
          <span className='settings-connection'><StatusDot tone={connection.tone} />{connection.label}</span>
          <button type='button' className='settings-icon-button' aria-label={t('chat:providerProfilesPanel.reDetection')} title={t('chat:providerProfilesPanel.reDetection')} disabled={health.loading} onClick={() => { void health.refresh(); }}><Icon name={health.loading ? 'spinner' : 'reload'} size={16} /></button>
        </div>
      </div>
      {health.error && <p className='settings-inline-message is-error' role='alert'>{health.error}</p>}
      <SettingsGroup title={t('settings:aboutSettings.operatingEnvironment')}>
        <div className='settings-stats'>
          <SettingsStat label={t('settings:aboutSettings.platformArchitecture')} value={daemon?.environment ? `${daemon.environment.platform} / ${daemon.environment.arch}` : t('chat:providerProfilesPanel.notAvailable')} />
          <SettingsStat label='Node.js' value={daemon?.environment?.nodeVersion ?? t('chat:providerProfilesPanel.notAvailable')} />
          <SettingsStat label={t('settings:aboutSettings.operationMode')} value={import.meta.env.MODE} />
          <SettingsStat label={t('settings:aboutSettings.protocolVersion')} value={daemon?.protocolVersion ?? t('chat:providerProfilesPanel.notAvailable')} />
          <SettingsStat label={t('settings:aboutSettings.storage')} tone={storage ? storage.ok ? 'ok' : 'error' : 'idle'} value={storage ? `schema ${storage.schemaVersion} · ${storage.journalMode}` : t('chat:providerProfilesPanel.notAvailable')} wide />
          <div className='settings-stat is-wide'>
            <span className='settings-stat-label'>{t('settings:aboutSettings.dataDirectory')}</span>
            <PathPill value={daemon?.environment?.dataDirectory ?? ''} />
          </div>
        </div>
      </SettingsGroup>
      <SettingsGroup title={t('settings:aboutSettings.whenMachineIsRunning')} description={t('settings:aboutSettings.availableRuntimesDetectedByDaemon')}>
        <div className='settings-stats'>
          {daemon?.runtimes.map(runtime => (
            <SettingsStat key={runtime.runtimeId} label={runtime.runtimeId} tone={runtime.available ? 'ok' : runtime.detecting ? undefined : 'error'} value={runtime.available ? t('chat:providerProfilesPanel.available') : runtime.detecting ? t('settings:aboutSettings.underDetection') : t('chat:providerProfilesPanel.notAvailable')} />
          ))}
          {!daemon?.runtimes.length && <SettingsStat label={t('settings:aboutSettings.runtime')} value={t('chat:providerProfilesPanel.notAvailable')} wide />}
        </div>
      </SettingsGroup>
      <SettingsGroup title={t('settings:aboutSettings.localData')}>
        <SettingsCard>
          <SettingsRow title={t('settings:aboutSettings.clearLocalPreferences')} description={t('settings:aboutSettings.resetRuntimeNotificationsSortingAndSessionSelection')}>
            <button type='button' className='secondary-button settings-danger' onClick={() => setConfirmClear(true)}>{t('settings:aboutSettings.clearPreferences')}</button>
          </SettingsRow>
        </SettingsCard>
      </SettingsGroup>
      {confirmClear && <ConfirmDialog title={t('settings:aboutSettings.clearLocalPreferences2')} description={t('settings:aboutSettings.runtimeNotificationsHomePageSortingAndSession')} confirmText={t('settings:aboutSettings.clearPreferences')} onCancel={() => setConfirmClear(false)} onConfirm={() => {
        clearBrowserPreferences();
        window.location.reload();
      }} />}
    </div>
  );
}
