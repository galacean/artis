import type { ChatMessageRecord, CreativeSessionSnapshot, InteractionResponse, ProviderProfileSummary, RunTask, RuntimeListResponse } from '@galacean/artis-app-protocol';
import { useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { PluginBlocks } from '../plugins/session';
import { usePlugin } from '../../shared/plugins';
import { errorCodeMessage } from '../../shared/i18n/error-codes';
import { translate as t, formatNumber, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { APIProviderIcon } from './api-provider-icon';
import { AgentIcon } from './agent-icon';
import { buildAssistantTurn, splitSuggestedActions } from './model/build-assistant-turn';
import { resolveAssistantIdentity } from './model/assistant-identity';
import { RunActivity } from './run-activity';
import { WorkResultsCard } from './work-results-card';
import { MediaAssetCard } from './media-asset-card';
import { ExportAssetCard } from './export-asset-card';
import { MarkdownText } from '../shared/markdown';
import { InteractionCard, InteractionReply, InteractionSubmittedLine } from './interaction-card';
import { collectSubmittedReplies } from './model/interaction-replies';
import { exportRegeneration, mediaRegeneration } from './model/asset-regeneration';
import { chatTimeLabel } from './chat-view-model';

type AssistantMessageProps = { onLocateWork?: (itemIds: string[]) => boolean; message: ChatMessageRecord; projectId?: string; proposalReview?: ReactNode; providerProfiles?: ProviderProfileSummary[]; runtimes?: RuntimeListResponse['runtimes']; showIdentity?: boolean; canvasReady?: boolean; creativeSessions?: CreativeSessionSnapshot[]; onSubmitInteractionResponse?: (interactionId: string, response: InteractionResponse) => Promise<void>; onSendSuggestedAction?: (message: string, task?: RunTask) => Promise<void>; retryMessage?: string; suggestedActionsDisabled?: boolean }

export function AssistantMessage ({ onLocateWork, message, projectId, proposalReview, providerProfiles = [], runtimes = [], showIdentity = true, canvasReady = false, creativeSessions = [], onSubmitInteractionResponse, onSendSuggestedAction, retryMessage, suggestedActionsDisabled = false }: AssistantMessageProps): React.JSX.Element {
  const locale = useLocale();
  const renderBlock = useContext(PluginBlocks);
  const mediaEnabled = usePlugin('media-generation');
  const [tick, setTick] = useState(() => Date.now());
  const viewModel = useMemo(() => buildAssistantTurn(message, tick, creativeSessions), [message, tick, creativeSessions]);
  const activityTerminal = viewModel.activity !== undefined && ['suspended', 'completed', 'failed', 'canceled'].includes(viewModel.activity.state);
  const isActiveRun = !activityTerminal && (
    message.runStatus === 'running'
    || viewModel.activity?.state === 'running'
    || Boolean(message.runId && message.events.some(event => event.type === 'start') && !message.events.some(event => event.type === 'end'))
  );

  useEffect(() => {
    if (!isActiveRun) {
      return;
    }
    const timer = window.setInterval(() => {
      setTick(Date.now());
    }, 1_000);

    return () => {
      window.clearInterval(timer);
    };
  }, [isActiveRun]);
  const [copied, setCopied] = useState(false);
  const identity = resolveAssistantIdentity(message, providerProfiles, runtimes);
  const submittedReplies = collectSubmittedReplies(viewModel.content, creativeSessions);
  const endEvent = [...message.events].reverse().find(event => event.type === 'end');
  const endReason = endEvent?.type === 'end' ? endEvent.payload.reason : undefined;
  const isRunFinished = ['completed', 'failed', 'canceled'].includes(message.runStatus ?? '')
    || ['completed', 'failed', 'canceled'].includes(endReason ?? '');
  const timestamp = isRunFinished
    ? endEvent?.occurredAt ?? message.endedAt ?? message.events.at(-1)?.occurredAt ?? message.updatedAt
    : undefined;
  const usage = viewModel.usage;
  const hasUsage = usage !== undefined && (usage.totalTokens !== undefined || usage.partial || usage.mediaTaskCount > 0);
  const showRunFooter = isRunFinished && hasUsage && timestamp !== undefined;
  const mediaUsageTooltip = usage && usage.mediaTaskCount > 0 ? [
    `${t('common:usage.media')}: ${(usage.mediaTokens === undefined ? undefined : formatNumber(usage.mediaTokens, locale)) ?? t('common:usage.unknown')}`,
    usage.unknownMediaTasks > 0 ? t('common:usage.partial') : undefined,
  ].filter(Boolean).join(' ') : undefined;
  const usageTooltip = usage ? [
    usage.modelInputTokens !== undefined ? `${t('common:usage.input')}: ${formatNumber(usage.modelInputTokens, locale)}` : undefined,
    usage.modelOutputTokens !== undefined ? `${t('common:usage.output')}: ${formatNumber(usage.modelOutputTokens, locale)}` : undefined,
    mediaUsageTooltip,
  ].filter(Boolean).join('\n') || undefined : undefined;
  const usageAriaLabel = [
    timestamp ? chatTimeLabel(timestamp, locale) : undefined,
    usage?.totalTokens !== undefined ? `${formatNumber(usage.totalTokens, locale)} tokens${usage.partial ? ` (${t('common:usage.partial')})` : ''}` : undefined,
    usage?.partial && usage.totalTokens === undefined ? `${t('common:usage.unknown')} tokens (${t('common:usage.partial')})` : undefined,
    usageTooltip?.replaceAll('\n', ' · '),
  ].filter(Boolean).join(' · ');
  const copy = (): void => {
    void navigator.clipboard.writeText(message.content).then(() => {
      setCopied(true); window.setTimeout(() => {
        setCopied(false);
      }, 1_200);
    });
  };

  return (
    <>
    <article className={`chat-message chat-message-assistant${message.runStatus === 'failed' ? ' is-error' : ''}`}>
      {showIdentity && <div className='assistant-identity'><span className='assistant-avatar'>{identity.icon === 'provider' ? <APIProviderIcon providerId={identity.providerId as 'deepseek' | 'kimi' | undefined} fallback='api' /> : identity.icon === 'brand' ? <span className='assistant-avatar-fallback'>A</span> : <AgentIcon icon={identity.icon} />}</span><strong>{identity.displayName}</strong></div>}
      <div className='assistant-blocks'>
        {viewModel.activity && <RunActivity activity={viewModel.activity} />}
        {viewModel.content.map(block => {
          if (block.type === 'work-results') {
            return isRunFinished || endReason === 'suspended' || message.runStatus === 'suspended'
              ? <WorkResultsCard key={block.id} results={block.results} canvasReady={canvasReady} onLocate={onLocateWork} /> : null;
          }
          if (block.type === 'text') {
            const parsed = splitSuggestedActions(block.content);

            return <div key={block.id} className='assistant-copy'>
              {parsed.content && <MarkdownText>{parsed.content}</MarkdownText>}
              {parsed.form && <>
                <h3 className='assistant-suggested-heading'>{parsed.form.heading}</h3>
                <ul className='assistant-suggested-actions'>{parsed.form.actions.map((action, index) => {
                  const disabled = !onSendSuggestedAction || suggestedActionsDisabled;

                  return <li key={`${index}-${action.message}`}><a href='#agent-message' aria-disabled={disabled} tabIndex={disabled ? -1 : 0} onClick={event => {
                    event.preventDefault();
                    if (!disabled) {
                      void onSendSuggestedAction?.(action.message);
                    }
                  }}>{action.label}</a></li>;
                })}</ul>
              </>}
            </div>;
          }
          if (block.type === 'media') {
            return <MediaAssetCard key={block.id} task={block.task} regenerateDisabled={suggestedActionsDisabled} onRegenerate={mediaEnabled && onSendSuggestedAction ? task => {
              const regeneration = mediaRegeneration(task);

              return onSendSuggestedAction(regeneration.message, regeneration.task);
            } : undefined} />;
          }
          if (block.type === 'interaction') {
            const current = creativeSessions.flatMap(session => session.interactions).find(interaction => interaction.request.interactionId === block.request.interactionId);
            const snapshot = current ?? { request: block.request, state: block.state };
            const onSubmit = (response: InteractionResponse): Promise<void> => onSubmitInteractionResponse?.(block.request.interactionId, response) ?? Promise.resolve();

            // The full answers are rendered as the user's reply after this message.
            if (submittedReplies.has(block.id)) {
              return <InteractionSubmittedLine key={block.id} snapshot={snapshot} onSubmit={onSubmit} />;
            }

            return <InteractionCard key={block.id} snapshot={snapshot} onSubmit={onSubmit} />;
          }
          if (block.type === 'export') {
            return <ExportAssetCard key={block.id} asset={block.asset} projectId={projectId} regenerateDisabled={suggestedActionsDisabled} onRegenerate={onSendSuggestedAction && block.request ? () => {
              const regeneration = exportRegeneration(block.asset.fileName, block.request!);

              return onSendSuggestedAction(regeneration.message, regeneration.task);
            } : undefined} />;
          }
          if (block.type === 'proposal' && !block.resolved) {
            return <div key={block.id}>{proposalReview}</div>;
          }
          if (block.type === 'error') {
            const rateLimited = block.code === 'OPENAI_RATE_LIMITED';
            const canRetry = rateLimited && block.retryable && Boolean(retryMessage?.trim()) && Boolean(onSendSuggestedAction);
            const retry = (): void => {
              if (retryMessage?.trim() && onSendSuggestedAction) {
                void onSendSuggestedAction(retryMessage);
              }
            };

            return <div key={block.id} className='assistant-error' role='alert'><Icon name='exclamation' /><span title={rateLimited ? undefined : block.message}>{rateLimited ? t('chat:assistantMessage.currentRequestForModelServiceIsToo') : errorCodeMessage(block.code)}</span>{canRetry && <button type='button' disabled={suggestedActionsDisabled} onClick={retry}>{t('app:appBootstrapState.tryAgain')}</button>}</div>;
          }

          return renderBlock?.(block, { canvasReady, onSendSuggestedAction, suggestedActionsDisabled }) ?? null;
        })}
        {proposalReview && !viewModel.content.some(block => block.type === 'proposal' && !block.resolved) && <div>{proposalReview}</div>}
        {!viewModel.content.some(block => block.type === 'text') && message.content && <div className='assistant-copy'><MarkdownText>{message.content}</MarkdownText></div>}
      </div>
      {(message.content || showRunFooter) && <footer className={`assistant-footer${showRunFooter && usage ? ' has-usage' : ''}${showRunFooter && message.runId ? ' has-run' : ''}`}>
        {message.content && <button type='button' data-tooltip={t('chat:assistantMessage.copyReply')} data-tooltip-pos='top' aria-label={t('chat:assistantMessage.copyReply')} onClick={copy}>{copied ? <Icon name='check' /> : <Icon name='copy' />}</button>}
        {showRunFooter && <span className='assistant-footer-usage' data-tooltip={usageTooltip} data-tooltip-pos='top' aria-label={usageAriaLabel} tabIndex={usageTooltip ? 0 : undefined}>
          {timestamp && <time dateTime={timestamp}>{chatTimeLabel(timestamp, locale)}</time>}
          {usage && (usage.totalTokens !== undefined || usage.partial) && <span> • {(usage.totalTokens === undefined ? undefined : formatNumber(usage.totalTokens, locale)) ?? t('common:usage.unknown')} tokens{usage.partial ? ` (${t('common:usage.partial')})` : ''}</span>}
        </span>}
      </footer>}
    </article>
    {[...submittedReplies.values()].map(reply => <InteractionReply key={reply.id} answers={reply.answers} />)}
    </>
  );
}
