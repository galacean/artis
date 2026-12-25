import { useState } from 'react';
import { PluginSettings } from '../features/settings/plugin-settings';
import { translate as t, useDisplayMessage, localizedMessage, useLocale } from '../shared/i18n/react';
import { navigate } from './use-route';
import { projectHref } from './routes';
import { HomeHero } from '../features/home/home-hero';
import { HomeRail } from '../features/home/home-rail';
import { ProjectsView } from '../features/home/projects-view';
import { useLaunchProject } from '../features/home/use-launch-project';
import { useProjectList } from '../features/projects';
import { SettingsDialog, useRuntimeSettings } from '../features/settings';
import type { SettingsSection } from '../features/settings';
import type { ExecutionControls } from '../features/composer';
import { ProviderProfilesContent } from '../features/chat/provider-profiles-panel';
import { MediaProvidersContent } from '../features/chat/media-providers-panel';
import { GeneralSettings } from '../features/settings/general-settings';
import { OpenWithSettings } from '../features/settings/open-with-settings';
import { AboutSettings } from '../features/settings/about-settings';

export function HomeRoute (): React.JSX.Element {
  useLocale();
  const projects = useProjectList();
  const openProject = (projectId: string): void => { navigate({ name: 'project', projectId }); };
  const launchProject = useLaunchProject(projects, openProject);
  const runtimeSettings = useRuntimeSettings();
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useDisplayMessage();
  const [settingsOpen, setSettingsOpen] = useState(() => ['open-with', 'plugins'].includes(new URLSearchParams(window.location.search).get('settings') ?? ''));
  const [settingsSection, setSettingsSection] = useState<SettingsSection>(new URLSearchParams(window.location.search).get('settings') === 'plugins' ? 'plugins' : settingsOpen ? 'open-with' : 'model');
  const createProject = (): void => {
    setCreating(true);
    setCreateError(undefined);
    void projects.create({ titleSource: 'default', title: '' }).then(project => openProject(project.id), (caught: unknown) => {
      setCreateError(caught instanceof Error ? caught : localizedMessage('app:brandMenu.unableToCreateProject'));
    }).finally(() => setCreating(false));
  };

  const openSettings = (section: SettingsSection): void => {
    setSettingsSection(section);
    setSettingsOpen(true);
  };
  const runtimeAvailable = runtimeSettings.runtimes.some(runtime => runtime.runtimeId === runtimeSettings.runtimeId && runtime.available);
  const canLaunch = runtimeSettings.daemonOnline && runtimeAvailable && (runtimeSettings.runtimeId !== 'openai' || Boolean(runtimeSettings.providerProfileId));
  const execution: ExecutionControls = {
    runtimeId: runtimeSettings.runtimeId,
    runtimes: runtimeSettings.runtimes,
    providerProfileId: runtimeSettings.providerProfileId,
    providerProfiles: runtimeSettings.providerProfiles,
    daemonOnline: runtimeSettings.daemonOnline,
    onRuntimeChange: runtimeSettings.chooseRuntime,
    onProviderProfileChange: runtimeSettings.chooseProviderProfile,
    onRefreshRuntimes: runtimeSettings.refreshDaemon,
    onOpenSettings: () => openSettings('model'),
  };
  const unavailableReason = !runtimeSettings.daemonOnline
    ? t('app:homeRoute.localServiceIsNotConnectedAndCan')
    : runtimeSettings.runtimes.find(runtime => runtime.runtimeId === runtimeSettings.runtimeId)?.detecting && !runtimeAvailable
      ? t('settings:aboutSettings.underDetection')
    : !runtimeAvailable
      ? t('app:homeRoute.thereIsCurrentlyNoAvailableRuntimeComplete')
      : runtimeSettings.runtimeId === 'openai' && !runtimeSettings.providerProfileId
        ? t('app:homeRoute.selectConfiguredApiProviderInSettingsFirst')
        : undefined;

  return (
    <main className='home-shell'>
      <HomeRail creating={creating} onCreate={createProject} onOpenSettings={() => openSettings('general')} />
      <div className='home-main' id='home-main'>
        <HomeHero execution={execution} canLaunch={canLaunch} unavailableReason={unavailableReason} launchProject={launchProject} />
        <ProjectsView projectList={projects} creating={creating} createError={createError} projectHref={projectHref} onCreate={createProject} onOpenProject={openProject} />
      </div>
      <SettingsDialog open={settingsOpen} activeSection={settingsSection} onSectionChange={setSettingsSection} onClose={() => {
        setSettingsOpen(false);
        const url = new URL(window.location.href);

        if (['open-with', 'plugins'].includes(url.searchParams.get('settings') ?? '')) {
          url.searchParams.delete('settings');
          window.history.replaceState(window.history.state, '', url);
        }
      }} contents={{
        general: health => <GeneralSettings health={health} />,
        plugins: <PluginSettings />,
        openWith: <OpenWithSettings />,
        model: <ProviderProfilesContent
          activeProfileId={runtimeSettings.providerProfileId}
          activeRuntimeId={runtimeSettings.runtimeId}
          daemonOnline={runtimeSettings.daemonOnline}
          localRuntimeModels={runtimeSettings.runtimeModelByRuntime}
          profiles={runtimeSettings.providerProfiles}
          runtimes={runtimeSettings.runtimes}
          onLocalRuntimeModelChange={runtimeSettings.chooseRuntimeModel}
          onSelect={runtimeSettings.chooseProviderProfile}
          onRuntimeChange={runtimeSettings.chooseRuntime}
          onLoadRuntimeModels={runtimeSettings.loadRuntimeModels}
          onRefreshRuntimes={runtimeSettings.refreshDaemon}
          onSave={runtimeSettings.saveProviderProfile}
          onLoadModels={async profileId => (await runtimeSettings.getProviderModels(profileId)).models} />,
        media: <MediaProvidersContent />,
        about: health => <AboutSettings health={health} />,
      }} />
    </main>
  );
}
