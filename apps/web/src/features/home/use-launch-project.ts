import { useCallback } from 'react';
import { truncateTitle } from '@galacean/artis-app-protocol';
import type { ComposerMode } from '../composer/task-types';
import { translate as t, LocalizedError } from '../../shared/i18n';
import type { ProjectListState } from '../projects';
import { AppClient } from '../../shared/api/app-client';
import { uploadAttachments } from '../../shared/upload-attachments';
import { clearPendingLaunch, writePendingLaunch } from '../session';

const client = new AppClient();

export type LaunchProject = (message: string, files: File[], agentId: ComposerMode, pluginPreferences?: Record<string, unknown>) => Promise<void>

export function useLaunchProject (projectList: Pick<ProjectListState, 'create' | 'remove'>, onOpenProject: (projectId: string) => void): LaunchProject {
  const { create, remove } = projectList;

  return useCallback<LaunchProject>(async (message, files, agentId, pluginPreferences) => {
    let project: Awaited<ReturnType<ProjectListState['create']>> | undefined;

    try {
      const trimmedMessage = message.trim();
      const title = truncateTitle(trimmedMessage, 20);

      project = await create(title ? { titleSource: 'prompt', title } : { titleSource: 'default', title: '' });
      const attachments = await uploadAttachments(client, project.id, files);

      writePendingLaunch(project.id, { message: trimmedMessage, attachments, agentId, ...(pluginPreferences ? { pluginPreferences } : {}) });
      onOpenProject(project.id);
    } catch (caught) {
      if (project) {
        clearPendingLaunch(project.id);
        try {
          await remove(project.id);
        } catch (cleanupError) {
          const failure = cleanupError instanceof Error ? cleanupError.message : t('home:useLaunchProject.unknownError');
          const launchFailure = caught instanceof Error ? caught.message : t('home:useLaunchProject.unknownError');

          throw new LocalizedError('home:useLaunchProject.startupFailedProjectCleanupNotCompleted', { value1: launchFailure, value2: failure }, { cause: cleanupError });
        }
      }
      throw caught;
    }
  }, [create, remove, onOpenProject]);
}
