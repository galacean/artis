import type { ReactNode } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';

export function SettingsGroup ({ title, description, children }: { title: string; description?: string; children: ReactNode }): React.JSX.Element {
  useLocale();

  return (
    <section className='settings-group'>
      <header className='settings-group-head'>
        <h3>{title}</h3>
        {description && <p>{description}</p>}
      </header>
      {children}
    </section>
  );
}

export function SettingsCard ({ children, className = '' }: { children: ReactNode; className?: string }): React.JSX.Element {
  useLocale();

  return <div className={`settings-card${className ? ` ${className}` : ''}`}>{children}</div>;
}

type SettingsRowProps = {
  title: string;
  description?: string;
  children?: ReactNode;
  /** Use a shared field width for right-hand controls so their right edges align within a card. */
  field?: boolean;
}

export function SettingsRow ({ title, description, children, field = false }: SettingsRowProps): React.JSX.Element {
  useLocale();

  return (
    <div className='settings-row'>
      <div className='settings-row-copy'>
        <strong>{title}</strong>
        {description && <small>{description}</small>}
      </div>
      {children !== undefined && <div className={`settings-row-control${field ? ' is-field' : ''}`}>{children}</div>}
    </div>
  );
}

export type StatusTone = 'ok' | 'error' | 'idle'

export function StatusDot ({ tone }: { tone: StatusTone }): React.JSX.Element {
  useLocale();

  return <span className={`settings-dot is-${tone}`} aria-hidden='true' />;
}

type SettingsStatProps = {
  label: string;
  value: ReactNode;
  tone?: StatusTone;
  wide?: boolean;
}

/** Read-only key/value tiles: label above value, with column count adapting to container width. */
export function SettingsStat ({ label, value, tone, wide = false }: SettingsStatProps): React.JSX.Element {
  useLocale();

  return (
    <div className={`settings-stat${wide ? ' is-wide' : ''}`}>
      <span className='settings-stat-label'>{label}</span>
      <span className='settings-stat-value'>{tone && <StatusDot tone={tone} />}{value}</span>
    </div>
  );
}

type PathPillProps = {
  value: string;
  copied?: boolean;
  onCopy?: () => void;
}

export function PathPill ({ value, copied = false, onCopy }: PathPillProps): React.JSX.Element {
  useLocale();

  return (
    <div className='settings-path'>
      <code title={value || undefined}>{value || t('chat:providerProfilesPanel.notAvailable')}</code>
      {onCopy && <button type='button' className='settings-path-copy' aria-label={t('settings:settingsCard.copyPath')} title={t('settings:settingsCard.copyPath')} disabled={!value} onClick={onCopy}><Icon name={copied ? 'check' : 'copy'} size={14} /></button>}
    </div>
  );
}
