import { useEffect, useState } from 'react';
import { translate as t, useLocale } from '../../shared/i18n/react';
import type { StaticTranslationKey } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import type { AssistantTurnViewModel, RunActivityEntry, RunActivityState } from './model/build-assistant-turn';
import { formatDuration } from './model/build-assistant-turn';
import { ThinkingBlock } from './thinking-block';
import { ToolCard } from './tool-card';
import { MediaTaskActivity } from './task-activity-card';

type RunActivityProps = { activity: NonNullable<AssistantTurnViewModel['activity']> }
const STATE_KEYS: Record<RunActivityState, StaticTranslationKey> = { queued: 'chat:runActivity.inPreparation', running: 'chat:runActivity.inProcessing', suspended: 'chat:runActivity.waitingForReply', completed: 'chat:pinnedTodo.complete', failed: 'chat:runActivity.abnormalEnd', canceled: 'chat:conversationMenu.canceled' };

export function RunActivity ({ activity }: RunActivityProps): React.JSX.Element {
  useLocale();
  const [expanded, setExpanded] = useState(activity.defaultExpanded);
  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (!manual && activity.state === 'running') {
      setExpanded(activity.defaultExpanded);
    }
  }, [activity.defaultExpanded, activity.state, manual]);
  const stateIcon = activity.state === 'running' || activity.state === 'queued' ? <Icon name='spinner' /> : activity.state === 'completed' ? <Icon name='check-circle' /> : activity.state === 'failed' ? <Icon name='exclamation' /> : <Icon name='pause-circle' />;
  const current = activity.currentEntry;
  const currentLabel = current ? entryLabel(current) : t(STATE_KEYS[activity.state]);

  if (activity.entries.length === 0 && (activity.state === 'failed' || activity.state === 'canceled')) {
    return <section className={`run-activity is-${activity.state}`}>
      <div className='run-activity-notice' role={activity.state === 'failed' ? 'alert' : 'status'}><span className='run-activity-state'>{stateIcon}</span><span className='run-activity-label'>{t(STATE_KEYS[activity.state])}</span>{activity.durationMs !== undefined && <span className='run-activity-duration'><Icon name='clock' />{formatDuration(t, activity.durationMs)}</span>}</div>
    </section>;
  }

  return <section className={`run-activity is-${activity.state}${expanded ? ' is-expanded' : ''}`}>
    <button type='button' className='run-activity-summary' aria-live={activity.state === 'running' ? 'polite' : undefined} aria-expanded={expanded} onClick={() => {
      setManual(true); setExpanded(value => !value);
    }}>
      <span className='run-activity-state'>{stateIcon}</span><span className='run-activity-label'>{t(STATE_KEYS[activity.state])}{activity.state === 'running' && currentLabel !== t(STATE_KEYS.running) ? ` · ${currentLabel}` : ''}</span>{activity.durationMs !== undefined && <span className='run-activity-duration'><Icon name='clock' />{formatDuration(t, activity.durationMs)}</span>}<Icon name='chevron-down' className={`run-activity-chevron${expanded ? ' is-open' : ''}`} aria-hidden='true' />
    </button>
    <div hidden={!expanded} className={`run-activity-disclosure${expanded ? ' is-open' : ''}`}><div className='run-activity-timeline'>{activity.entries.map(entry => <ActivityEntry key={entry.id} entry={entry} />)}</div></div>
  </section>;
}

function ActivityEntry ({ entry }: { entry: RunActivityEntry }): React.JSX.Element {
  useLocale();
  if (entry.type === 'thinking') {
    return <div className='run-activity-entry is-thinking'><ThinkingBlock active={entry.active} content={entry.content} durationMs={entry.durationMs} nested /></div>;
  }
  if (entry.type === 'tool') {
    return <div className='run-activity-entry'><ToolCard name={entry.name} input={entry.input} result={entry.result} isError={entry.isError} timeline /></div>;
  }
  if (entry.type === 'media') {
    return <div className='run-activity-entry'><MediaTaskActivity task={entry.task} /></div>;
  }

  const warning = entry.status === 'diagnostic';

  return <div className={`run-activity-entry is-status${warning ? ' is-warning' : ''}`}><span className='activity-status-dot' aria-hidden='true'><Icon name={warning ? 'exclamation' : 'spinner'} /></span><span className='activity-status-text'>{entryLabel(entry)}</span></div>;
}

function entryLabel (entry: RunActivityEntry): string {
  if (entry.type === 'thinking') {
    return t('chat:runActivity.thinking');
  }
  if (entry.type === 'tool') {
    return entry.name;
  }
  if (entry.type === 'media') {
    return entry.task.model;
  }

  return entry.messageKey ? t(entry.messageKey) : entry.message ?? entry.status;
}
