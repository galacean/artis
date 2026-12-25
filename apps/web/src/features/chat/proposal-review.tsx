import type { CanvasCommandProposal, CanvasCommandResult } from '@galacean/artis-agent-sdk/protocol';
import type { CanvasCommandValidation } from '@galacean/artis-agent-sdk';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import type { CanvasProposalCapture } from '../canvas/canvas-session';

export type ProposalReviewState = {
  capture?: CanvasProposalCapture;
  error?: string;
  proposal: CanvasCommandProposal;
  receipt?: CanvasCommandResult;
  rejectionRequested?: boolean;
  rejectionResult?: CanvasCommandResult;
  result?: CanvasCommandResult;
  retryable?: boolean;
  submitted?: boolean;
  status: 'applying' | 'applied' | 'failed' | 'rejected' | 'stale' | 'unsupported' | 'valid' | 'validating';
  validation?: CanvasCommandValidation;
}

type ProposalReviewProps = {
  onApply: () => void;
  onReject: () => void;
  review: ProposalReviewState;
}

export function ProposalReview ({ onApply, onReject, review }: ProposalReviewProps): React.JSX.Element {
  useLocale();
  const requiresConfirmation = review.validation?.requiresConfirmation ?? review.proposal.requiresConfirmation;
  const canApply = review.status === 'valid';
  const isPending = review.status === 'validating' || review.status === 'applying';
  const isAdding = review.proposal.commands.some(command => command.commandId === 'item.create');
  const pendingStatus = review.status === 'applying'
    ? isAdding ? t('chat:proposalReview.addingToCanvas') : t('chat:proposalReview.applyingCanvasModifications')
    : t('chat:proposalReview.verifyingCanvasModification');
  const riskLabel = review.proposal.risk === 'high' ? t('chat:proposalReview.highRisk') : review.proposal.risk === 'medium' ? t('chat:proposalReview.mediumRisk') : t('chat:proposalReview.lowRisk');
  const statusLabel = isPending ? pendingStatus
    : canApply ? requiresConfirmation ? t('chat:proposalReview.needToConfirm') : t('chat:proposalReview.canBeApplied')
      : review.status === 'applied' ? t('chat:proposalReview.appliedToCanvas')
        : review.status === 'stale' ? t('chat:proposalReview.canvasHasChangedResubmitModifications')
          : review.status === 'unsupported' ? t('chat:proposalReview.currentCanvasDoesNotSupportThisOperation')
            : review.status === 'rejected' ? t('chat:proposalReview.thisModificationHasBeenRejected') : t('chat:proposalReview.canvasOperationFailed');
  const detail = !isPending
    ? [review.proposal.intent, ...(!canApply && review.error ? [review.error] : [])].filter(Boolean).join(' · ')
    : undefined;
  const reviewStatus = [statusLabel, detail].filter(Boolean).join(' · ');
  const canRetry = review.status === 'failed' && review.retryable;
  const role = review.status === 'failed' ? 'alert' : isPending || !canApply ? 'status' : 'group';
  const statusIcon = isPending ? 'spinner'
    : review.status === 'failed' || review.status === 'stale' || review.status === 'unsupported' ? 'exclamation'
      : review.status === 'rejected' ? 'close' : 'check';
  const statusTone = isPending ? 'is-pending'
    : review.status === 'applied' ? 'is-applied'
      : review.status === 'failed' || review.status === 'stale' || review.status === 'unsupported' ? 'is-error'
        : review.status === 'rejected' ? 'is-neutral' : 'is-ready';

  return (
    <div className={`proposal-review-row ${statusTone}${canApply || canRetry ? ' is-actionable' : ''}`} role={role} aria-label={reviewStatus}>
      <span className='proposal-review-icon' aria-hidden='true'><Icon name={statusIcon} /></span>
      <span className='proposal-review-summary'>
        <span className='proposal-review-heading'>
          <strong>{statusLabel}</strong>
          {canApply && <span className={`proposal-risk is-${review.proposal.risk}`}>{riskLabel}</span>}
        </span>
        {detail && <span>{detail}</span>}
      </span>
      {canApply && <>
        <div className='proposal-review-controls'>
          <div className='proposal-inline-actions'>
            <button type='button' onClick={onApply} className='proposal-text-action is-primary'>{t('chat:proposalReview.application')}</button>
            {requiresConfirmation && <button type='button' onClick={onReject} className='proposal-text-action'>{t('chat:proposalReview.reject')}</button>}
          </div>
        </div>
      </>}
      {canRetry && <div className='proposal-review-controls'><button type='button' onClick={onApply} className='proposal-text-action is-primary'>{review.rejectionRequested ? t('chat:proposalReview.retryRejected') : review.submitted ? t('chat:proposalReview.retrySynchronization') : t('chat:proposalReview.retrySubmission')}</button></div>}
    </div>
  );
}
