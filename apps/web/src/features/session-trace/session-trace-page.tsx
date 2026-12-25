import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ConversationSummary, MediaTaskRecord, ModelRequestInfo, ProjectRecord } from '@galacean/artis-app-protocol';
import { productConfig } from 'virtual:product-config';
import { getLocale } from '../../shared/i18n';
import {
  translate as t,
  fixedTranslator,
  formatDate,
  formatNumber,
  displayProjectTitle,
  displayConversationTitle,
  useLocale,
} from '../../shared/i18n/react';
import type { StaticTranslationKey } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { FieldSelect } from '../../components/ui';
import { CodeBlock } from '../shared/code-highlight';
import { MarkdownText } from '../shared/markdown';
import { buildTimeline, collectErrorRunIds, isRunActive, runStatusTone } from './model/timeline-builder';
import { computeStats } from './model/session-stats';
import type { SessionStats } from './model/session-stats';
import { safeJSON } from './model/timeline-event';
import type { TimelineNode, TimelineNodeKind, TimelineTone } from './model/timeline-node';
import { useSessionTrace } from './use-session-trace';
import './session-trace.css';

const KIND_KEYS: Record<TimelineNodeKind, StaticTranslationKey> = {
  'user-input': 'trace:timelineBuilder.userInput',
  'run-meta': 'trace:sessionTracePage.operationOverview',
  'run-start': 'trace:timelineBuilder.operationStarts',
  'thinking-stream': 'trace:sessionTracePage.thoughtFlow',
  'text-stream': 'trace:timelineBuilder.textOutput',
  'tool-call': 'trace:sessionTracePage.toolCall',
  'tool-result': 'trace:sessionTracePage.toolResults',
  'canvas-proposal': 'trace:sessionTracePage.canvasProposal',
  'media-task': 'trace:sessionTracePage.mediaTasks',
  'ui-workflow': 'trace:sessionTracePage.uiWorkflow',
  'ui-draft': 'trace:sessionTracePage.uiDraft',
  'ui-artifact': 'trace:sessionTracePage.uiProduct',
  'interaction-request': 'trace:sessionTracePage.interactionRequest',
  'interaction-result': 'trace:sessionTracePage.interactiveResults',
  'creative-session': 'trace:sessionTracePage.authoringSession',
  'canvas-render': 'trace:sessionTracePage.canvasPreview',
  'canvas-export': 'trace:sessionTracePage.canvasExport',
  'status': 'trace:sessionTracePage.statusDiagnosis',
  'usage': 'trace:timelineBuilder.dosage',
  'diagnostic': 'trace:sessionTracePage.diagnosis',
  'error': 'trace:sessionTracePage.error',
  'run-end': 'trace:sessionTracePage.runEnds',
  'model-request': 'trace:sessionTracePage.bottomMoldRequest',
  'unclassified': 'trace:sessionTracePage.unclassifiedEvents',
};

const KIND_ORDER: TimelineNodeKind[] = [
  'user-input', 'run-meta', 'run-start', 'thinking-stream', 'text-stream',
  'tool-call', 'tool-result', 'canvas-proposal', 'media-task', 'ui-workflow', 'ui-draft', 'ui-artifact',
  'interaction-request', 'interaction-result', 'creative-session', 'canvas-render', 'canvas-export', 'status',
  'usage', 'diagnostic', 'error', 'run-end', 'model-request', 'unclassified',
];

const ALL_KINDS = new Set<TimelineNodeKind>(KIND_ORDER);

function formatTime (iso: string): string {
  return formatDate(iso, { hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 }, getLocale());
}
function formatDay (iso: string): string {
  return formatDate(iso, { year: 'numeric', month: '2-digit', day: '2-digit' }, getLocale());
}

function nodeIcon (node: TimelineNode): React.ReactNode {
  switch (node.kind) {
    case 'user-input': return <Icon name='user' />;
    case 'run-meta': return <Icon name='robot' />;
    case 'run-start': return <Icon name='play-circle' />;
    case 'thinking-stream': return <Icon name='bulb' />;
    case 'text-stream': return <Icon name='thunderbolt' />;
    case 'tool-call': return <Icon name='tool' />;
    case 'tool-result': return node.tone === 'danger' ? <Icon name='close-circle' /> : <Icon name='check-circle' />;
    case 'canvas-proposal': return <Icon name='picture' />;
    case 'media-task': return <Icon name='picture' />;
    case 'ui-workflow': return <Icon name='tool' />;
    case 'ui-draft': return <Icon name='code' />;
    case 'ui-artifact': return <Icon name='picture' />;
    case 'interaction-request': return <Icon name='info-circle' />;
    case 'interaction-result': return node.tone === 'success' ? <Icon name='check-circle' /> : <Icon name='info-circle' />;
    case 'creative-session': return <Icon name='robot' />;
    case 'canvas-render': return <Icon name='picture' />;
    case 'canvas-export': return <Icon name='download' />;
    case 'status': return <Icon name='info-circle' />;
    case 'usage': return <Icon name='field-time' />;
    case 'diagnostic': return <Icon name='info-circle' />;
    case 'error': return <Icon name='exclamation' />;
    case 'run-end': return node.tone === 'danger' ? <Icon name='close-circle' /> : node.tone === 'warning' ? <Icon name='exclamation' /> : <Icon name='check-circle' />;
    case 'model-request': return <Icon name='code' />;
    case 'unclassified': return <Icon name='info-circle' />;
    default: return <Icon name='info-circle' />;
  }
}

function toneClass (tone: TimelineTone): string {
  return `is-tone-${tone}`;
}

async function copyText (text: string): Promise<boolean> {
  if (!navigator.clipboard?.writeText) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);

    return true;
  } catch {
    return false;
  }
}

function useCopyFeedback (durationMs = 1800): { copied: boolean; copy: (text: string) => void } {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
    }
  }, []);

  const copy = useCallback((text: string) => {
    void copyText(text).then(ok => {
      if (!ok) {
        return;
      }
      setCopied(true);
      if (timerRef.current !== undefined) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = undefined;
      }, durationMs);
    });
  }, [durationMs]);

  return { copied, copy };
}

function ModelRequestDetail ({ request }: { request: ModelRequestInfo }): React.JSX.Element {
  useLocale();
  const prompt = request.prompt ?? request.systemPrompt ?? '';
  const label = request.prompt ? t('trace:sessionTracePage.completePromptWord') : t('trace:sessionTracePage.systemPromptWords');

  return (
    <div className='st-rich'>
      <div className='st-tags'>
        {request.runtimeId && <span className='st-tag'>runtime · {request.runtimeId}</span>}
        {request.model && <span className='st-tag'>model · {request.model}</span>}
        {request.reasoning && <span className='st-tag'>reasoning · {request.reasoning}</span>}
        {request.providerProfileId && <span className='st-tag'>provider · {request.providerProfileId}</span>}
        {request.canvasRevision !== undefined && <span className='st-tag'>{t('trace:sessionTracePage.canvasRev')}{request.canvasRevision}</span>}
      </div>
      {prompt && (
        <div className='st-rich-block'>
          <span className='st-rich-label'>{label}{request.promptTruncated ? t('trace:sessionTracePage.truncated') : ''}</span>
          <pre className='st-prompt-block'>{prompt}</pre>
        </div>
      )}
      {request.messages && request.messages.length > 0 && (
        <details className='st-rich-section'>
          <summary>{t('trace:sessionTracePage.messageSequence')}{request.messages.length}{request.messagesTruncated ? t('trace:sessionTracePage.truncated2') : ''})</summary>
          <CodeBlock className='st-card-raw' code={safeJSON(request.messages, t)} language='json' />
        </details>
      )}
      {request.tools && request.tools.length > 0 && (
        <details className='st-rich-section'>
          <summary>{t('trace:sessionTracePage.toolDefinition')}{request.tools.length})</summary>
          <CodeBlock className='st-card-raw' code={safeJSON(request.tools, t)} language='json' />
        </details>
      )}
    </div>
  );
}

function MediaTaskDetail ({ task }: { task: MediaTaskRecord }): React.JSX.Element {
  useLocale();
  const toneCls = task.status === 'failed' ? 'is-danger' : task.status === 'done' ? 'is-success' : task.status === 'interrupted' || task.status === 'cancelled' ? 'is-warning' : 'is-info';

  return (
    <div className='st-rich'>
      <div className='st-tags'>
        <span className={'st-tag ' + toneCls}>{task.status}</span>
        <span className='st-tag'>{task.surface}</span>
        <span className='st-tag'>{task.providerId}</span>
        <span className='st-tag'>{task.model}</span>
      </div>
      {task.request.prompt && (
        <div className='st-rich-block'>
          <span className='st-rich-label'>{t('canvas:canvasElementInfoPanel.promptWord')}</span>
          <pre className='st-prompt-block'>{task.request.prompt}</pre>
        </div>
      )}
      {task.request.inputAssetPaths && task.request.inputAssetPaths.length > 0 && (
        <div className='st-rich-line'>{t('trace:sessionTracePage.inputMaterial')}{task.request.inputAssetPaths.join('、')}</div>
      )}
      {task.file && <div className='st-rich-line'>{t('trace:sessionTracePage.output')}{task.file.path} ({task.file.mimeType}, {task.file.size} B)</div>}
      {task.request.options && Object.keys(task.request.options).length > 0 && (
        <details className='st-rich-section'>
          <summary>{t('trace:sessionTracePage.requestOptions')}</summary>
          <CodeBlock className='st-card-raw' code={safeJSON(task.request.options, t)} language='json' />
        </details>
      )}
      {task.progress.length > 0 && (
        <details className='st-rich-section'>
          <summary>{t('trace:sessionTracePage.progress')}{task.progress.length})</summary>
          <div className='st-progress'>
            {task.progress.map((item, index) => (
              <div key={index} className='st-progress-item'>
                <span className='st-progress-time'>{formatTime(item.occurredAt)}</span>
                <span>{item.message}{item.percent !== undefined ? ` (${item.percent}%)` : ''}</span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function TimelineNodeView ({ node, errorRunIdSet }: { node: TimelineNode; errorRunIdSet: ReadonlySet<string> }): React.JSX.Element {
  useLocale();
  const [open, setOpen] = useState(false);
  const { copied, copy } = useCopyFeedback();
  const isStream = node.kind === 'thinking-stream' || node.kind === 'text-stream';
  const hasRaw = node.raw.length > 0;
  const collapsible = isStream || (node.kind === 'user-input' && (node.detail?.length ?? 0) > 120) || hasRaw;
  const copyableRunId = node.runId && (node.tone === 'danger' || (node.kind === 'run-meta' && errorRunIdSet.has(node.runId))) ? node.runId : undefined;

  return (
    <div id={`st-card-${node.id}`} className={`st-node is-kind-${node.kind} ${toneClass(node.tone)}`}>
      <div className='st-node-rail'>
        <span className='st-node-dot' aria-hidden='true'>{nodeIcon(node)}</span>
        <span className='st-node-line' aria-hidden='true' />
      </div>
      <div className='st-card'>
        <div className='st-card-top'>
          <div
            className={`st-card-head${collapsible ? ' is-toggle' : ''}`}
            role={collapsible ? 'button' : undefined}
            tabIndex={collapsible ? 0 : undefined}
            aria-expanded={collapsible ? open : undefined}
            aria-label={collapsible ? (open ? t('trace:sessionTracePage.collapseDetails') : t('trace:sessionTracePage.expandDetails')) : undefined}
            onClick={collapsible ? () => {
              setOpen(value => !value);
            } : undefined}
            onKeyDown={collapsible ? (event: React.KeyboardEvent<HTMLDivElement>) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault(); setOpen(value => !value);
              }
            } : undefined}
          >
            <span className='st-card-kind'>{t(KIND_KEYS[node.kind])}</span>
            <span className='st-card-title' title={node.title}>{node.title}</span>
            {node.firstEventId !== undefined && <span className='st-card-eventid'>#{node.firstEventId}{node.lastEventId !== node.firstEventId ? `–${node.lastEventId}` : ''}</span>}
            <span className='st-card-time'>{formatTime(node.occurredAt)}</span>
            {collapsible && (
              <span className='st-card-toggle' aria-hidden='true'>
                <Icon name='chevron-down' size={12} className={open ? 'is-open' : ''} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 140ms ease' }} />
              </span>
            )}
          </div>
          {copyableRunId && (
            <button
              type='button'
              className={`st-copy-runid${copied ? ' is-copied' : ''}`}
              aria-label={copied ? t('trace:sessionTracePage.copiedRunId') : `${t('trace:sessionTracePage.copyRunId')}: ${copyableRunId}`}
              data-tooltip={copied ? t('trace:sessionTracePage.copiedRunId') : `${t('trace:sessionTracePage.copyRunId')}: ${copyableRunId}`}
              data-tooltip-pos='top'
              onClick={() => {
                copy(copyableRunId);
              }}
            >
              <Icon name={copied ? 'check' : 'copy'} size={11} />
              <span>{copied ? t('trace:sessionTracePage.copiedRunId') : t('trace:sessionTracePage.copyRunId')}</span>
            </button>
          )}
        </div>
        {node.summary && <p className='st-card-summary'>{node.summary}</p>}
        {!isStream && node.kind !== 'user-input' && node.detail && node.detail !== node.summary && (!collapsible || open) && <p className='st-card-detail'>{node.detail}</p>}
        {open && isStream && node.kind === 'thinking-stream' && (
          <div className='st-card-thinking'><MarkdownText muted>{node.streamText ?? node.detail ?? ''}</MarkdownText></div>
        )}
        {open && isStream && node.kind === 'text-stream' && (
          <div className='st-card-text'><MarkdownText>{node.streamText ?? node.detail ?? ''}</MarkdownText></div>
        )}
        {open && node.kind === 'user-input' && node.detail && node.detail !== node.summary && (
          <p className='st-card-detail st-card-full-input'>{node.detail}</p>
        )}
        {open && !isStream && node.kind === 'media-task' && node.mediaTask && (
          <MediaTaskDetail task={node.mediaTask} />
        )}
        {open && !isStream && node.kind === 'model-request' && node.modelRequest && (
          <ModelRequestDetail request={node.modelRequest} />
        )}
        {open && hasRaw && (
          <details className='st-rich-section st-json-section'>
            <summary>{t('trace:sessionTracePage.completeEventJson')}{node.raw.length}</summary>
            <CodeBlock className='st-card-raw' code={safeJSON(node.raw.length === 1 ? node.raw[0] : node.raw, t)} language='json' />
          </details>
        )}
      </div>
    </div>
  );
}

function StatsStrip ({ stats, errorRunIds }: { stats: SessionStats; errorRunIds: string[] }): React.JSX.Element {
  useLocale();
  const { copied, copy } = useCopyFeedback();
  const active = isRunActive(stats.latestRunStatus);
  const latestTone = runStatusTone(stats.latestRunStatus);
  const errorRunLabel = errorRunIds.length > 1
    ? t('trace:sessionTracePage.copyErrorRunIds', { value1: errorRunIds.length })
    : t('trace:sessionTracePage.copyErrorRunId');

  return (
    <div className='st-meta-stats'>
      <span className='st-stat'><Icon name='user' />{t('trace:sessionTracePage.user')}<strong>{stats.userTurns}</strong></span>
      <span className='st-stat'><Icon name='robot' />{t('trace:sessionTracePage.assistant')}<strong>{stats.assistantTurns}</strong></span>
      <span className='st-stat'><Icon name='play-circle' />{t('trace:sessionTracePage.run')}<strong>{stats.runCount}</strong></span>
      <span className='st-stat'><Icon name='tool' />{t('chat:toolPresentation.tools')}<strong>{stats.toolCalls}</strong>{stats.toolErrors > 0 && <span style={{ color: 'var(--danger)' }}> · {stats.toolErrors} {t('trace:sessionTracePage.wrong')}</span>}</span>
      <span className='st-stat'><Icon name='picture' />{t('trace:sessionTracePage.proposalModel')}<strong>{stats.proposals}</strong></span>
      <span className='st-stat'><Icon name='field-time' />Tokens <strong>{formatNumber(stats.totalTokens, getLocale())}</strong> {t('trace:sessionTracePage.model')}{formatNumber(stats.modelTokens, getLocale())} {t('trace:sessionTracePage.media')}{formatNumber(stats.mediaTokens, getLocale())}{stats.mediaTasksUnknown > 0 ? t('trace:sessionTracePage.mediaTaskUsageUnknown', { value1: stats.mediaTasksUnknown }) : ''})</span>
      <span className='st-stat'><Icon name='clock' />{t('trace:sessionTracePage.timeConsuming')}<strong>{(stats.totalDurationMs / 1000).toFixed(1)}s</strong></span>
      {stats.latestRunStatus && (
        <span className={`st-stat ${latestTone === 'success' ? 'is-success' : latestTone === 'danger' ? 'is-danger' : latestTone === 'warning' ? 'is-warning' : ''}`}>
          <Icon name='reload' className={active ? 'ix-icon-spin' : undefined} />{t('trace:sessionTracePage.latestOperation')}<strong>{stats.latestRunStatus}</strong>
        </span>
      )}
      {errorRunIds.length > 0 && (
        <button
          type='button'
          className={`st-stat st-stat-action ${copied ? 'is-success' : 'is-danger'}`}
          aria-label={copied ? t('trace:sessionTracePage.copiedRunId') : `${errorRunLabel}: ${errorRunIds.join(', ')}`}
          data-tooltip={copied ? t('trace:sessionTracePage.copiedRunId') : errorRunIds.join('\n')}
          onClick={() => {
            copy(errorRunIds.join('\n'));
          }}
        >
          <Icon name={copied ? 'check' : 'copy'} />
          <span>{copied ? t('trace:sessionTracePage.copiedRunId') : errorRunLabel}</span>
        </button>
      )}
    </div>
  );
}

function KindFilterDropdown ({
  kindFilter,
  setKindFilter,
  counts,
}: {
  kindFilter: Set<TimelineNodeKind>;
  setKindFilter: (next: Set<TimelineNodeKind>) => void;
  counts: Map<TimelineNodeKind, number>;
}): React.JSX.Element {
  useLocale();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointer = (event: MouseEvent): void => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointer);

    return () => {
      document.removeEventListener('mousedown', handlePointer);
    };
  }, [open]);
  const toggle = (kind: TimelineNodeKind): void => {
    const next = new Set(kindFilter);

    if (next.has(kind)) {
      next.delete(kind);
    } else {
      next.add(kind);
    }
    setKindFilter(next);
  };
  const allSelected = kindFilter.size === KIND_ORDER.length;

  return (
    <div className='st-kind-dropdown' ref={wrapperRef}>
      <button
        type='button'
        className={`st-kind-trigger${open ? ' is-open' : ''}`}
        aria-haspopup='listbox'
        aria-expanded={open}
        onClick={() => {
          setOpen(value => !value);
        }}
      >
        <span>{t('trace:sessionTracePage.eventType')}</span>
        <span className='st-kind-count'>{kindFilter.size}/{KIND_ORDER.length}</span>
        <Icon name='chevron-down' className={open ? 'is-flipped' : ''} />
      </button>
      {open && (
        <div className='st-kind-panel' role='listbox'>
          <div className='st-kind-actions'>
            <button type='button' className='st-kind-action' onClick={() => {
              setKindFilter(new Set(ALL_KINDS));
            }} disabled={allSelected}>{t('trace:sessionTracePage.selectAll')}</button>
            <button type='button' className='st-kind-action' onClick={() => {
              setKindFilter(new Set());
            }} disabled={kindFilter.size === 0}>{t('trace:sessionTracePage.clear')}</button>
          </div>
          <div className='st-kind-list'>
            {KIND_ORDER.map(kind => (
              <label key={kind} className={`st-kind-item${kindFilter.has(kind) ? ' is-checked' : ''}`}>
                <input type='checkbox' checked={kindFilter.has(kind)} onChange={() => {
                  toggle(kind);
                }} />
                <span className='st-kind-check' aria-hidden='true' />
                <span className='st-kind-label'>{t(KIND_KEYS[kind])}</span>
                <span className='st-kind-item-count'>{counts.get(kind) ?? 0}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TimelineNav ({ nodes, filtered, onLocate }: {
  nodes: TimelineNode[];
  filtered: TimelineNode[];
  onLocate: (nodeId: string) => void;
}): React.JSX.Element {
  useLocale();
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const toggleGroup = useCallback((groupIndex: number) => {
    setCollapsed(prev => {
      if (!prev.has(groupIndex)) {
        return new Set(prev).add(groupIndex);
      }
      const next = new Set(prev);

      next.delete(groupIndex);

      return next;
    });
  }, []);

  const groups = useMemo(() => {
    const map = new Map<string, { index: number; label: string }>();
    let index = 0;
    let current: { index: number; label: string } | undefined;

    for (const node of nodes) {
      if (node.kind === 'user-input') {
        index += 1;
        current = { index, label: (node.detail ?? node.title).trim() };
        map.set(node.id, current);
      } else if (current) {
        map.set(node.id, current);
      } else {
        map.set(node.id, { index: 0, label: '' });
      }
    }

    return map;
  }, [nodes]);

  const rendered = useMemo(() => {
    const out: React.JSX.Element[] = [];
    let lastIndex: number | undefined;
    let lastCollapsed = false;

    for (const node of filtered) {
      const group = groups.get(node.id);
      const groupIndex = group?.index ?? 0;

      if (groupIndex !== lastIndex) {
        lastIndex = groupIndex;
        lastCollapsed = collapsed.has(groupIndex);
        if (groupIndex > 0 && group) {
          out.push(
            <button
              key={`group-${groupIndex}-${node.id}`}
              type='button'
              className={`st-nav-group${lastCollapsed ? ' is-collapsed' : ''}`}
              title={group.label}
              aria-expanded={!lastCollapsed}
              onClick={() => {
                toggleGroup(groupIndex);
              }}
            >
              <Icon name='chevron-right' className='st-nav-group-caret' />
              <span className='st-nav-group-index'>{t('app:workspace.dialogue')}{groupIndex}</span>
              <span className='st-nav-group-text'>{group.label}</span>
            </button>,
          );
        } else {
          out.push(
            <button
              key={`group-prelude-${node.id}`}
              type='button'
              className={`st-nav-group${lastCollapsed ? ' is-collapsed' : ''}`}
              aria-expanded={!lastCollapsed}
              onClick={() => {
                toggleGroup(groupIndex);
              }}
            >
              <Icon name='chevron-right' className='st-nav-group-caret' />
              <span className='st-nav-group-index'>{t('trace:sessionTracePage.start')}</span>
            </button>,
          );
        }
      }
      if (lastCollapsed) {
        continue;
      }
      out.push(
        <button
          key={node.id}
          type='button'
          className={`st-nav-item ${toneClass(node.tone)}`}
          onClick={() => {
            onLocate(node.id);
          }}
          title={`${t(KIND_KEYS[node.kind])} · ${node.title}`}
        >
          <span className='st-nav-icon' aria-hidden='true'>{nodeIcon(node)}</span>
          <span className='st-nav-kind'>{t(KIND_KEYS[node.kind])}</span>
        </button>,
      );
    }

    return out;
  }, [filtered, groups, collapsed, toggleGroup, onLocate]);

  if (rendered.length === 0) {
    return (
      <nav className='st-nav' aria-label={t('trace:sessionTracePage.timelineNavigation')}>
        <span className='st-nav-empty'>{t('trace:sessionTracePage.noEventsYet')}</span>
      </nav>
    );
  }

  return (
    <nav className='st-nav' aria-label={t('trace:sessionTracePage.timelineNavigation')}>
      {rendered}
    </nav>
  );
}

function ConversationPicker ({
  projects,
  conversations,
  selectedProjectId,
  selectedConversationId,
  onSelectProject,
  onSelectConversation,
}: {
  projects: ProjectRecord[];
  conversations: ConversationSummary[];
  selectedProjectId: string;
  selectedConversationId: string;
  onSelectProject: (projectId: string) => void;
  onSelectConversation: (conversationId: string) => void;
}): React.JSX.Element {
  useLocale();
  const selectedConversation = conversations.find(conversation => conversation.id === selectedConversationId);

  return (
    <>
      <span className='st-select-field'>
        <FieldSelect size='sm' ariaLabel={t('trace:sessionTracePage.selectItem')} value={selectedProjectId} placeholder={t('trace:sessionTracePage.selectItem')} options={projects.map(project => ({ value: project.id, label: displayProjectTitle(project, t) }))} onChange={onSelectProject} />
      </span>
      <span className='st-select-field'>
        <FieldSelect size='sm' ariaLabel={t('trace:sessionTracePage.selectSession')} value={selectedConversationId} placeholder={t('trace:sessionTracePage.selectSession')} options={conversations.map(conversation => ({ value: conversation.id, label: t('trace:sessionTracePage.items', { value1: displayConversationTitle(conversation, t) || t('trace:timelineBuilder.session', { value1: conversation.id }), value2: conversation.messageCount }) }))} onChange={onSelectConversation} />
      </span>
      {selectedConversation && (
        <span style={{ color: 'var(--text-soft)', fontSize: 11, whiteSpace: 'nowrap' }}>
          {formatDay(selectedConversation.createdAt)} {t('trace:sessionTracePage.create')}{selectedConversation.updatedAt && selectedConversation.updatedAt !== selectedConversation.createdAt ? t('trace:sessionTracePage.update', { value1: formatTime(selectedConversation.updatedAt) }) : ''}
        </span>
      )}
    </>
  );
}

export function SessionTracePage (): React.JSX.Element {
  const locale = useLocale();
  const trace = useSessionTrace();
  const [kindFilter, setKindFilter] = useState<Set<TimelineNodeKind>>(new Set(ALL_KINDS));
  const [search, setSearch] = useState('');
  const [follow, setFollow] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const jumpingRef = useRef(false);
  const jumpTimerRef = useRef<number | undefined>(undefined);

  const nodes = useMemo(() => buildTimeline(trace.messages, fixedTranslator(locale)), [trace.messages, locale]);
  const stats = useMemo(() => computeStats(trace.messages), [trace.messages]);
  const errorRunIds = useMemo(() => collectErrorRunIds(nodes), [nodes]);
  const errorRunIdSet = useMemo(() => new Set(errorRunIds), [errorRunIds]);
  const kindCounts = useMemo(() => {
    const map = new Map<TimelineNodeKind, number>();

    for (const node of nodes) {
      map.set(node.kind, (map.get(node.kind) ?? 0) + 1);
    }

    return map;
  }, [nodes]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();

    return nodes.filter(node => {
      if (!kindFilter.has(node.kind)) {
        return false;
      }
      if (!needle) {
        return true;
      }
        const haystack = `${node.title} ${node.summary ?? ''} ${node.detail ?? ''} ${node.streamText ?? ''} ${safeJSON(node.raw, t)}`.toLowerCase();

      return haystack.includes(needle);
    });
  }, [nodes, kindFilter, search]);

  const handleScroll = (event: React.UIEvent<HTMLDivElement>): void => {
    if (jumpingRef.current) {
      return;
    }
    const container = event.currentTarget;
    const atEnd = container.scrollHeight - container.scrollTop - container.clientHeight <= 48;

    setFollow(prev => prev === atEnd ? prev : atEnd);
  };

  useEffect(() => {
    if (!follow) {
      return;
    }
    const container = scrollRef.current;

    if (container) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'instant' });
    }
  }, [trace.lastUpdated, follow, filtered.length]);

  const locateNode = useCallback((nodeId: string) => {
    setFollow(false);
    jumpingRef.current = true;
    if (jumpTimerRef.current !== undefined) {
      window.clearTimeout(jumpTimerRef.current);
    }
    const container = scrollRef.current;
    const el = document.getElementById(`st-card-${nodeId}`);

    if (container && el) {
      container.scrollTo({ top: container.scrollTop + el.getBoundingClientRect().top - container.getBoundingClientRect().top - 12, behavior: 'smooth' });
    }
    jumpTimerRef.current = window.setTimeout(() => {
      jumpingRef.current = false;
    }, 600);
  }, []);

  return (
    <div className='session-trace-root'>
      <header className='session-trace-toolbar'>
        <span className='st-title'>
          <strong>{productConfig.brand.name} {t('trace:sessionTracePage.sessionFullLinkDebugging')}</strong>
          <small>{t('trace:sessionTracePage.sessionTraceSingleSessionDimensionEventTraceback')}</small>
        </span>
        <ConversationPicker
          projects={trace.projects}
          conversations={trace.conversations}
          selectedProjectId={trace.selectedProjectId}
          selectedConversationId={trace.selectedConversationId}
          onSelectProject={trace.setSelectedProjectId}
          onSelectConversation={trace.setSelectedConversationId}
        />
        <div className='st-toolbar-spacer' />
        {trace.streaming && <span style={{ color: 'var(--primary-strong)', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name='pause-circle' />{t('trace:sessionTracePage.sseReceiving')}</span>}
        <button type='button' className={`st-live-toggle${trace.live ? ' is-active' : ''}`} onClick={() => {
          trace.setLive(!trace.live);
        }} title={t('trace:sessionTracePage.automaticallyPullAndOngoingEventStreamAfter')}>
          <span className='st-live-dot' />{trace.live ? t('trace:sessionTracePage.followInRealTime') : t('chat:uiWorkflowCard.suspended')}
        </button>
        <button type='button' className='st-icon-button' title={t('trace:sessionTracePage.refresh')} aria-label={t('trace:sessionTracePage.refresh')} onClick={() => { void trace.refresh(); }}><Icon name='reload' /></button>
      </header>

      <div className='st-meta-bar'>
        <StatsStrip stats={stats} errorRunIds={errorRunIds} />
        <div className='st-meta-spacer' />
        <div className='st-meta-controls'>
          <div className='st-search'>
            <Icon name='search' />
            <input type='search' placeholder={t('trace:sessionTracePage.searchEventTitleContent')} value={search} onChange={event => {
              setSearch(event.target.value);
            }} aria-label={t('trace:sessionTracePage.searchEvent')} />
          </div>
          <KindFilterDropdown kindFilter={kindFilter} setKindFilter={setKindFilter} counts={kindCounts} />
        </div>
      </div>

      <div className='session-trace-body'>
        <TimelineNav key={trace.selectedConversationId} nodes={nodes} filtered={filtered} onLocate={locateNode} />
        <div className='st-timeline-scroll' ref={scrollRef} onScroll={handleScroll}>
          {trace.status === 'loading' && trace.messages.length === 0 ? (
            <div className='st-loading'><Icon name='reload' className='ix-icon-spin' />{t('trace:sessionTracePage.loadingSessionEvents')}</div>
          ) : trace.error && trace.messages.length === 0 ? (
            <div className='st-empty'><Icon name='exclamation' /><strong>{t('trace:sessionTracePage.loadingFailed')}</strong><span>{trace.error}</span></div>
          ) : filtered.length === 0 ? (
            <div className='st-empty'><Icon name='info-circle' /><strong>{t('trace:sessionTracePage.noMatchingEvents')}</strong><span>{t('trace:sessionTracePage.adjustFilteringConditionsOrTrySwitchingSessions')}</span></div>
          ) : (
            <div className='st-timeline'>
              {renderTimelineGroups(filtered, errorRunIdSet)}
            </div>
          )}
        </div>
      </div>

      <button type='button' className='st-fab' title={follow ? t('trace:sessionTracePage.turnOffAutomaticFollowingBottom') : t('trace:sessionTracePage.followLatestEvents')} onClick={() => {
        setFollow(value => !value);
      }} aria-label={t('trace:sessionTracePage.switchAutomaticFollow')}>
        {follow ? <Icon name='chevron-down' size={12} /> : <Icon name='chevron-down' size={12} />}
      </button>
    </div>
  );
}

function renderTimelineGroups (nodes: TimelineNode[], errorRunIdSet: ReadonlySet<string>): React.JSX.Element[] {
  const result: React.JSX.Element[] = [];
  let currentDay = '';

  for (const node of nodes) {
    const day = formatDay(node.occurredAt);

    if (day !== currentDay) {
      currentDay = day;
      result.push(<div key={`day-${day}-${node.id}`} className='st-day-separator'>{day}</div>);
    }
    result.push(<TimelineNodeView key={node.id} node={node} errorRunIdSet={errorRunIdSet} />);
  }

  return result;
}
