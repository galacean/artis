import { useEffect, useId, useRef, useState } from 'react';
import type { HtmlQualityFinding, UIArtifactRevisionListResponse, UIArtifactSummary, UIHTMLQualityReport } from '../protocol.js';
import type { MessageHost, StaticTranslationKey } from './messages.js';
import { workflowStageLabel } from './stage.js';

type UIWorkflowStatus = 'running' | 'paused' | 'completed' | 'failed' | 'canceled'
type UIArtifactStatus = 'planned' | 'attached' | 'attach-failed' | 'other-revision'

const WORKFLOW_STATUS_KEYS: Record<UIWorkflowStatus, StaticTranslationKey> = {
  running: 'chat:conversationMenu.inProgress',
  paused: 'chat:uiWorkflowCard.suspended',
  completed: 'chat:conversationMenu.completed',
  failed: 'chat:conversationMenu.failure',
  canceled: 'chat:conversationMenu.canceled',
};

const ARTIFACT_KIND_KEYS: Record<UIArtifactSummary['kind'], StaticTranslationKey> = {
  html: 'chat:chatComposer.interactivePrototype',
  image: 'chat:chatComposer.visualDraft',
  'design-system': 'canvas:uiDesignCard.designSpecification',
};

const ARTIFACT_STATUS_KEYS: Record<UIArtifactStatus, StaticTranslationKey> = {
  planned: 'chat:uiWorkflowCard.alreadyGeneratedWaitingToBeMounted',
  attached: 'chat:uiWorkflowCard.addedToCanvas',
  'attach-failed': 'chat:uiWorkflowCard.generateSuccessfullyAddFailed',
  'other-revision': 'chat:uiWorkflowCard.canvasHasBeenSwitchedToOtherVersions',
};

type CardHost = MessageHost & {
  usePlugin(id: string): boolean;
  Icon: React.ComponentType<{
    name: 'picture' | 'thunderbolt' | 'history' | 'chevron-up' | 'chevron-down' | 'spinner' | 'fit-selected' | 'reload' | 'plus' | 'check';
    size: number;
  }>;
  RegenerateAssetButton: React.ComponentType<{ name: string; disabled?: boolean; onRegenerate(): Promise<void> }>;
  UIQualityReport: React.ComponentType<{ report: UIHTMLQualityReport; disabled?: boolean; onApply?: (findings: HtmlQualityFinding[]) => Promise<void> }>;
};

/** Create a chat card component for displaying workflow progress, drafts, and works. */
export function createDesignCardsUI({ usePlugin, Icon, t, useLocale, useDisplayMessage, LocalizedError, RegenerateAssetButton, UIQualityReport }: CardHost) {
  function UIWorkflowTaskCard (props: {
    workflowId: string;
    status: UIWorkflowStatus;
    stage: string;
    progress: number;
  }): React.JSX.Element {
    useLocale();
    const progress = Number.isFinite(props.progress) ? Math.max(0, Math.min(100, Math.round(props.progress * 100))) : 0;
    const showStage = props.status === 'running';
    const showProgress = props.status === 'running' || props.status === 'completed';

    return (
      <section className='ui-workflow-card' aria-label={t('chat:uiWorkflowCard.uiDesignTask')}>
        <div className='ui-workflow-card-heading'>
          <div className='ui-workflow-card-title'>
            <span className='ui-workflow-card-icon' aria-hidden='true'><Icon name='picture' size={14} /></span>
            <strong>{t('chat:uiWorkflowCard.uiDesignTask')}</strong>
          </div>
          <span className={`ui-workflow-status is-${props.status}`} role='status'>{t(WORKFLOW_STATUS_KEYS[props.status])}</span>
        </div>
        {(showStage || showProgress) && <div className='ui-workflow-card-detail'>
          {showStage && <div className='ui-workflow-stage'>
            <span className='ui-workflow-stage-icon' aria-hidden='true'><Icon name='thunderbolt' size={13} /></span>
            <span className='ui-workflow-stage-copy'>
              <small>{t('chat:uiWorkflowCard.currentStage')}</small>
              <strong>{workflowStageLabel(props.stage, t)}</strong>
            </span>
          </div>}
          {showProgress && (
            <div className='ui-workflow-progress'>
              <div className='ui-workflow-progress-label'><span>{t('chat:uiWorkflowCard.stageProgress')}</span><strong>{progress}%</strong></div>
              <span className='ui-workflow-progress-track' role='progressbar' aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label={t('chat:uiWorkflowCard.processStageProgress', { value1: progress })}>
                <span className='ui-workflow-progress-fill' style={{ width: `${progress}%` }} />
              </span>
            </div>
          )}
        </div>}
      </section>
    );
  }
  function UIArtifactTaskCard (props: {
    artifact: UIArtifactSummary;
    logicalViewport: { width: number; height: number };
    status: UIArtifactStatus;
    canvasReady: boolean;
    attachmentVersion: number;
    onIsAttached?: (artifact: UIArtifactSummary) => Promise<boolean | undefined>;
    onGetAttachedRevision?: (artifactId: string) => Promise<number | undefined>;
    workflowId?: string;
    onAttach?: (artifact: UIArtifactSummary, logicalViewport: { width: number; height: number }, draftWorkflowId?: string, selectAfter?: boolean) => Promise<string>;
    onLoadRevisions?: (artifactId: string, signal: AbortSignal) => Promise<UIArtifactRevisionListResponse>;
    onRegenerate?: () => Promise<void>;
    onApplyQualityFindings?: (findings: HtmlQualityFinding[]) => Promise<void>;
    regenerateDisabled?: boolean;
  }): React.JSX.Element {
    useLocale();
    const { artifact, attachmentVersion, canvasReady, onGetAttachedRevision, onIsAttached, status: artifactStatus } = props;
    const enabled = usePlugin('ui-design');
    const onLoadRevisions = enabled ? props.onLoadRevisions : undefined;
    const [status, setStatus] = useState<UIArtifactStatus>(props.status);
    const [canvasRevision, setCanvasRevision] = useState<number>();
    const [attaching, setAttaching] = useState(false);
    const [error, setError] = useDisplayMessage();
    const [versionsOpen, setVersionsOpen] = useState(false);
    const [revisions, setRevisions] = useState<UIArtifactSummary[]>();
    const [versionsLoading, setVersionsLoading] = useState(false);
    const versionsMenuId = useId();
    const versionsTriggerRef = useRef<HTMLButtonElement>(null);
    const versionsMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!versionsOpen) {
        return;
      }
      const menu = versionsMenuRef.current;
      const trigger = versionsTriggerRef.current;

      if (!menu || !trigger) {
        return;
      }
      const rect = trigger.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const openAbove = spaceBelow < 180 && rect.top > spaceBelow;

      menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 192))}px`;
      menu.style.top = openAbove ? 'auto' : `${rect.bottom + 4}px`;
      menu.style.bottom = openAbove ? `${window.innerHeight - rect.top + 4}px` : 'auto';
      menu.style.maxHeight = `${Math.max(0, Math.min(240, openAbove ? rect.top - 12 : spaceBelow))}px`;
      menu.showPopover();
      menu.focus();
      const dismiss = (): void => menu.hidePopover();
      const dismissOnScroll = (event: Event): void => {
        if (event.target instanceof Node && menu.contains(event.target)) {
          return;
        }
        dismiss();
      };

      window.addEventListener('resize', dismiss);
      document.addEventListener('scroll', dismissOnScroll, true);

      return () => {
        window.removeEventListener('resize', dismiss);
        document.removeEventListener('scroll', dismissOnScroll, true);
        menu.hidePopover();
      };
    }, [versionsOpen]);

    useEffect(() => {
      if (!versionsOpen || revisions || !onLoadRevisions) {
        return;
      }
      const controller = new AbortController();

      setVersionsLoading(true);
      setError(undefined);
      void onLoadRevisions(artifact.id, controller.signal).then(response => {
        if (response.artifactId !== artifact.id) {
          throw new LocalizedError('chat:uiWorkflowCard.productVersionListDoesNotMatchCurrent');
        }
        if (!controller.signal.aborted) {
          setVersionsLoading(false);
          setRevisions([...response.revisions].sort((left, right) => right.revision - left.revision));
        }
      }).catch(caught => {
        if (!controller.signal.aborted) {
          setError(caught instanceof Error ? caught : new LocalizedError('chat:uiWorkflowCard.unableToReadProductVersion'));
        }
      }).finally(() => {
        if (!controller.signal.aborted) {
          setVersionsLoading(false);
        }
      });

      return () => controller.abort();
    }, [artifact.id, onLoadRevisions, revisions, versionsOpen]);

    useEffect(() => {
      if (!canvasReady || !onIsAttached) {
        return;
      }
      let active = true;

      setError(undefined);
      void onIsAttached(artifact).then(async attached => {
        if (attached === undefined) {
          return;
        }
        const otherRevision = attached || !onGetAttachedRevision ? undefined : await onGetAttachedRevision(artifact.id);

        if (!active) {
          return;
        }
        setCanvasRevision(attached ? artifact.revision : otherRevision);
        setStatus(attached ? 'attached' : otherRevision !== undefined && otherRevision !== artifact.revision ? 'other-revision' : artifactStatus);
      }).catch(caught => {
        if (active) {
          setError(caught instanceof Error ? caught : new LocalizedError('chat:uiWorkflowCard.unableToReadProductStatusInCanvas'));
        }
      });

      return () => {
        active = false;
      };
    }, [artifact, attachmentVersion, artifactStatus, canvasReady, onGetAttachedRevision, onIsAttached]);

    const attachArtifact = async (artifact: UIArtifactSummary): Promise<boolean> => {
      if (!props.onAttach || attaching) {
        return false;
      }
      setAttaching(true);
      setError(undefined);
      try {
        await props.onAttach(artifact, props.logicalViewport, props.workflowId, true);
        if (artifact.id === props.artifact.id) {
          setCanvasRevision(artifact.revision);
        }
        if (artifact.id === props.artifact.id && artifact.revision === props.artifact.revision) {
          setStatus('attached');
        }

        return true;
      } catch (caught) {
        if (artifact.id === props.artifact.id && artifact.revision === props.artifact.revision) {
          setStatus('attach-failed');
        }
        setError(caught instanceof Error ? caught : new LocalizedError('chat:uiWorkflowCard.failedToAddToCanvasTryAgain'));

        return false;
      } finally {
        setAttaching(false);
      }
    };

    const attachLabel = !canvasReady ? t('chat:uiWorkflowCard.canvasLoading') : attaching ? t('chat:uiWorkflowCard.updatingCanvasPositioningProduct') : status === 'attached' ? t('chat:uiWorkflowCard.positioningProducts') : status === 'attach-failed' ? t('chat:uiWorkflowCard.retryAddingToCanvas') : status === 'other-revision' ? t('chat:uiWorkflowCard.switchCanvasToThisVersion') : t('chat:uiWorkflowCard.addToCanvas');

    return (
        <section className='ui-artifact-card' aria-label={t('chat:uiWorkflowCard.uiDesignProduct')}>
          <div className='ui-artifact-card-heading'>
            <div className='ui-artifact-summary'>
              <strong title={artifact.title}>{artifact.title}</strong>
              <div className='ui-artifact-meta'>
                <span>{t(ARTIFACT_KIND_KEYS[artifact.kind])}</span>
                {artifact.kind !== 'image' && onLoadRevisions
                  ? <button
                    ref={versionsTriggerRef}
                    className='ui-artifact-version-toggle'
                    type='button'
                    data-tooltip={t('chat:uiWorkflowCard.historicalVersion')}
                    data-tooltip-pos='top'
                    aria-label={t('chat:uiWorkflowCard.historicalVersionCurrentVersion', { value1: canvasRevision ?? artifact.revision })}
                    aria-haspopup='menu'
                    aria-controls={versionsMenuId}
                    aria-expanded={versionsOpen}
                    onClick={() => setVersionsOpen(open => !open)}
                    onKeyDown={event => {
                      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault();
                        setVersionsOpen(true);
                      }
                    }}
                  >
                    <Icon name='history' size={12} />
                    <span>v{canvasRevision ?? artifact.revision}</span>
                    <Icon name={versionsOpen ? 'chevron-up' : 'chevron-down'} size={12} />
                  </button>
                  : <span>v{canvasRevision ?? artifact.revision}</span>}
                <span className={`ui-artifact-status is-${status}`} role='status'>{t(ARTIFACT_STATUS_KEYS[status])}</span>
              </div>
            </div>
            {(props.onAttach || enabled && props.onRegenerate) && <div className='ui-artifact-actions'>
              {enabled && props.onRegenerate && <RegenerateAssetButton name={artifact.title} disabled={props.regenerateDisabled || attaching} onRegenerate={props.onRegenerate} />}
              {props.onAttach && <button
                className='ui-artifact-attach'
                type='button'
                data-tooltip={attachLabel}
                data-tooltip-pos='top'
                aria-label={attachLabel}
                disabled={attaching || !canvasReady}
                onClick={() => { void attachArtifact(artifact); }}
              >
                <Icon name={attaching || !canvasReady ? 'spinner' : status === 'attached' ? 'fit-selected' : status === 'attach-failed' ? 'reload' : 'plus'} size={16} />
              </button>}
            </div>}
          </div>
          {error && <p className='ui-artifact-error' role='alert'>{error}</p>}
          {enabled && artifact.kind === 'html' && artifact.quality && <UIQualityReport key={`${artifact.id}@${artifact.revision}:${artifact.quality.sourceHash}`} report={artifact.quality} onApply={props.onApplyQualityFindings} disabled={props.regenerateDisabled || attaching} />}
          {enabled && versionsOpen && <div
            ref={versionsMenuRef}
            id={versionsMenuId}
            className='ui-artifact-versions'
            popover='auto'
            role='menu'
            aria-label={t('chat:uiWorkflowCard.historicalVersion')}
            tabIndex={-1}
            onToggle={event => {
              if (event.newState === 'closed') {
                setVersionsOpen(false);
              }
            }}
            onKeyDown={event => {
              if (event.key === 'Tab') {
                setVersionsOpen(false);

                return;
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                setVersionsOpen(false);
                versionsTriggerRef.current?.focus();

                return;
              }
              if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
                return;
              }
              event.preventDefault();
              const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
              const activeIndex = options.indexOf(document.activeElement as HTMLButtonElement);
              const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
                : event.key === 'ArrowDown' ? (activeIndex + 1) % options.length
                  : (activeIndex < 0 ? options.length - 1 : (activeIndex - 1 + options.length) % options.length);

              options[nextIndex]?.focus();
            }}
          >
            {versionsLoading && <small role='status'>{t('chat:uiWorkflowCard.readingVersion')}</small>}
            {revisions?.length === 0 && <small>{t('chat:uiWorkflowCard.noHistoricalVersionYet')}</small>}
            {revisions?.map(revision => <button
              type='button'
              role='menuitemradio'
              key={`${revision.id}@${revision.revision}`}
              disabled={attaching || !props.onAttach || !props.canvasReady}
              aria-checked={revision.revision === (canvasRevision ?? props.artifact.revision)}
              onClick={() => {
                setVersionsOpen(false);
                versionsTriggerRef.current?.focus();
                void attachArtifact(revision);
              }}
            >
              <span>{t('chat:providerProfilesPanel.version')}{revision.revision}</span>
              {revision.revision === (canvasRevision ?? props.artifact.revision) && <Icon name='check' size={14} />}
            </button>)}
          </div>}
        </section>
    );
  }

  return { UIWorkflowTaskCard, UIArtifactTaskCard };
}
