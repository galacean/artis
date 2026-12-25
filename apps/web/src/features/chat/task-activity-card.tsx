import type { MediaTaskRecord } from '@galacean/artis-app-protocol';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { errorCodeMessage, mediaStatusMessage } from '../../shared/i18n/error-codes';
import { Icon } from '../../components/icon';
import type { IconName } from '../../components/icon';

export function MediaTaskActivity ({ task }: { task: MediaTaskRecord }): React.JSX.Element {
  useLocale();
  const kindIcon: IconName = task.surface === 'video' ? 'video' : task.surface === 'audio' ? 'audio' : 'picture';
  const running = task.status === 'queued' || task.status === 'running';
  const latest = task.progress.at(-1)?.message;

  return (
    <div className={`task-activity-card is-${task.status}`}>
      <span className='task-activity-icon' aria-hidden='true'><Icon name={kindIcon} /></span>
      <div className='task-activity-meta'>
        <strong>{task.model}</strong>
        {task.error ? (
          <details>
            <summary>{errorCodeMessage(task.error.code)}</summary>
            <div dir='auto'>{task.error.message}</div>
          </details>
        ) : <small title={latest}>{mediaStatusMessage(task.status, t)}</small>}
      </div>
      {running ? <Icon name='spinner' className='task-activity-status' aria-hidden='true' /> : task.status === 'done' ? <Icon name='check-circle' className='task-activity-status' aria-hidden='true' /> : null}
    </div>
  );
}

export const TaskActivityCard = MediaTaskActivity;
