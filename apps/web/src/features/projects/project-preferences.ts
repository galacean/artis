import { readBrowserPreferences, writeBrowserPreferences } from '../../shared/preferences-store';

export function forgetProject (projectId: string): void {
  const preferences = readBrowserPreferences();
  const conversations = { ...preferences.activeConversationByProject };

  delete conversations[projectId];
  writeBrowserPreferences({
    activeConversationByProject: Object.keys(conversations).length ? conversations : undefined,
  });
}
