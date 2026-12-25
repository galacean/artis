import { useEffect } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { ModalCloseButton } from '../../components/dialog';
import { Icon } from '../../components/icon';
import { SETTINGS_SECTIONS } from './sections';
import type { SettingsSection, SettingsSectionContents } from './sections';
import { useDaemonHealth } from './use-daemon-health';

type SettingsDialogProps = {
  activeSection: SettingsSection;
  contents: SettingsSectionContents;
  onClose: () => void;
  onSectionChange: (section: SettingsSection) => void;
  open: boolean;
}

export function SettingsDialog ({ activeSection, contents, onClose, onSectionChange, open }: SettingsDialogProps): React.JSX.Element | null {
  useLocale();
  const health = useDaemonHealth(open);

  useEffect(() => {
    if (!open) {
      return;
    }
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [onClose, open]);

  if (!open) {
    return null;
  }
  const active = SETTINGS_SECTIONS.find(section => section.id === activeSection)!;

  return (
    <div className='settings-backdrop' onMouseDown={event => {
      if (event.target === event.currentTarget) {
        onClose();
      }
    }}>
      <section className='settings-panel' role='dialog' aria-modal='true' aria-labelledby='settings-dialog-title' onMouseDown={event => {
        event.stopPropagation();
      }}>
        <header className='settings-header'>
          <div>
            <p className='settings-eyebrow'>{t('app:workspace.setting')}</p>
            <div className='settings-heading-line'>
              <h2 id='settings-dialog-title'>{t(active.titleKey)}</h2>
              <p>{t(active.descriptionKey)}</p>
            </div>
          </div>
          <ModalCloseButton onClose={onClose} ariaLabel={t('chat:providerProfilesPanel.closeSettings')} autoFocus />
        </header>
        <div className='settings-layout'>
          <nav className='settings-navigation' aria-label={t('settings:settingsDialog.settingMenu')}>
            {SETTINGS_SECTIONS.map(section => (
              <button key={section.id} type='button' className={`settings-navigation-item${activeSection === section.id ? ' is-active' : ''}`} aria-current={activeSection === section.id ? 'page' : undefined} data-testid={`settings-nav-${section.id}`} title={t(section.titleKey)} onClick={() => {
                onSectionChange(section.id);
              }}>
                <Icon name={section.icon} />
                <strong>{t(section.titleKey)}</strong>
              </button>
            ))}
          </nav>
          {active.render(contents, health)}
        </div>
      </section>
    </div>
  );
}
