import type { ProjectRecord } from '@galacean/artis-app-protocol';
import { translate as t, relativeTime, useMinuteClock, displayProjectTitle, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';

export function ProjectListItem ({ project }: { project: ProjectRecord }): React.JSX.Element {
  const locale = useLocale();
  const now = useMinuteClock();

  return (
    <span className='project-list-item'>
      <strong title={displayProjectTitle(project, t)}>{displayProjectTitle(project, t)}</strong>
      <small>
        <span title={t('projects:projectListItem.latestUpdate')}><Icon name='clock' size={12} />{relativeTime(project.updatedAt, locale, now)}</span>
        <span title={t('projects:projectListItem.numberOfConversations')}><Icon name='comment' size={12} />{project.conversationCount ?? 0}</span>
        <span title={t('projects:projectListItem.canvasStorageTime')}><Icon name='layers' size={12} />{project.canvasSavedAt ? relativeTime(project.canvasSavedAt, locale, now) : t('app:workspace.notSaved')}</span>
      </small>
    </span>
  );
}
