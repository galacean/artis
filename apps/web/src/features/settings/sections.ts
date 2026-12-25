
import type { ReactNode } from 'react';
import type { DaemonHealthState } from './use-daemon-health';

export type SettingsSection = 'general' | 'model' | 'media' | 'open-with' | 'plugins' | 'about'
export type SettingsSectionContents = {
  general: (health: DaemonHealthState) => ReactNode;
  model: ReactNode;
  media: ReactNode;
  openWith: ReactNode;
  plugins: ReactNode;
  about: (health: DaemonHealthState) => ReactNode;
}

export const SETTINGS_SECTIONS = [
  {
    id: 'general',
    icon: 'settings',
    titleKey: 'settings:sections.general',
    descriptionKey: 'settings:sections.manageAppearanceNotificationsAndNativeItemStorage',
    render: (contents: SettingsSectionContents, health: DaemonHealthState) => contents.general(health),
  },
  {
    id: 'model',
    icon: 'sliders',
    titleKey: 'chat:providerProfilesPanel.modelAndProvider',
    descriptionKey: 'chat:providerProfilesPanel.selectNativeCliOrConfigureApiProvider',
    render: (contents: SettingsSectionContents) => contents.model,
  },
  {
    id: 'media',
    icon: 'picture',
    titleKey: 'settings:sections.mediaGenerationProvider',
    descriptionKey: 'settings:sections.configureImageVideoAndAudioGenerationServices',
    render: (contents: SettingsSectionContents) => contents.media,
  },
  {
    id: 'open-with',
    icon: 'appstore',
    titleKey: 'settings:openWith.title',
    descriptionKey: 'settings:openWith.description',
    render: (contents: SettingsSectionContents) => contents.openWith,
  },
  {
    id: 'plugins',
    icon: 'tool',
    titleKey: 'settings:plugins.title',
    descriptionKey: 'settings:plugins.description',
    render: (contents: SettingsSectionContents) => contents.plugins,
  },
  {
    id: 'about',
    icon: 'info',
    titleKey: 'settings:sections.about',
    descriptionKey: 'settings:sections.checkVersionOperatingEnvironmentAndLocalService',
    render: (contents: SettingsSectionContents, health: DaemonHealthState) => contents.about(health),
  },
] as const;
