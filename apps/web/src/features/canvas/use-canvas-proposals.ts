import { useEffect, useRef, useState } from 'react';
import type { CanvasCommandResult } from '@galacean/artis-agent-sdk/protocol';
import { translate as t } from '../../shared/i18n';
import { AppRequestError } from '../../shared/api/app-client';
import type { AgentRunState, ProposalReviewState } from '../chat';
import { resultForCanvasCapture } from './canvas-proposal-result';
import type { ArtisCanvasBridgeState } from './use-artis-canvas-bridge';

export function useCanvasProposals (agent: AgentRunState, canvas: ArtisCanvasBridgeState) {
  const [review, setReview] = useState<ProposalReviewState>();
  const handledProposalsRef = useRef<{ runId: string; proposalIds: Set<string> } | undefined>(undefined);

  const executeProposal = async (target: ProposalReviewState): Promise<void> => {
    if (!canvas.bridge) {
      return;
    }
    setReview({ ...target, status: 'applying' });
    let executed: CanvasCommandResult | undefined = target.receipt;
    let capture = target.capture;
    let result = target.result;
    let submitted = target.submitted === true;

    try {
      await canvas.beginProposal?.();
      executed ??= await canvas.bridge.execute(target.proposal);
      if (executed.status !== 'applied') {
        if (executed.persistent && executed.canvasRevision > executed.previousCanvasRevision) {
          capture ??= await canvas.captureForProposal();
          result ??= resultForCanvasCapture(executed, capture);
          if (!submitted) {
            await agent.sendCommandResult(result, capture, target.proposal.runId);
            submitted = true;
          }
          await canvas.markProposalCommitted(capture);
        } else {
          await agent.sendCommandResult(executed, undefined, target.proposal.runId);
        }
        const recoveryError = executed.errorCode === 'COMMAND_ROLLBACK_FAILED'
          ? t('canvas:useCanvasProposals.someModificationsCannotBeUndoneAndCurrent')
          : executed.errorCode === 'COMMAND_RECEIPT_FAILED'
            ? t('canvas:useCanvasProposals.planMayHaveTakenEffectButResult')
            : undefined;

        setReview({ ...target, status: executed.status, error: recoveryError, retryable: false });

        return;
      }
      if (executed.canvasRevision === executed.previousCanvasRevision) {
        await agent.sendCommandResult(executed, undefined, target.proposal.runId);
        setReview({ ...target, status: 'applied', error: undefined, retryable: false });

        return;
      }
      capture ??= await canvas.captureForProposal();
      result ??= resultForCanvasCapture(executed, capture);
      if (!submitted) {
        await agent.sendCommandResult(result, capture, target.proposal.runId);
        submitted = true;
      }
      await canvas.markProposalCommitted(capture);
      setReview({ ...target, status: 'applied', error: undefined, retryable: false });
    } catch (caught) {
      if (executed) {
        const versionConflict = caught instanceof AppRequestError && caught.code === 'CANVAS_VERSION_CONFLICT';
        let retryable = true;

        if (versionConflict) {
          retryable = await canvas.reconcileProposalConflict().catch(() => true);
        }
        if (versionConflict || (capture && capture.snapshot.canvasRevision < executed.canvasRevision)) {
          capture = undefined;
          result = undefined;
        }
        const errorMessage = retryable
          ? caught instanceof Error ? caught.message : t('canvas:useCanvasProposals.canvasModificationResultSubmissionFailed')
          : t('canvas:useCanvasProposals.sharedCanvasHasBeenUpdatedThisModification');

        setReview({ ...target, receipt: executed, capture, result, submitted, status: 'failed', retryable, error: errorMessage });

        return;
      }
      try {
        const snapshot = await canvas.bridge.getSnapshot();
        const failed: CanvasCommandResult = {
          proposalId: target.proposal.proposalId,
          status: 'rejected',
          previousCanvasRevision: snapshot.canvasRevision,
          canvasRevision: snapshot.canvasRevision,
          commands: target.proposal.commands.map(command => ({ commandInstanceId: command.commandInstanceId, status: 'rejected', errorCode: 'COMMAND_EXECUTION_FAILED' })),
          affectedElementIds: [],
          snapshot,
          errorCode: 'COMMAND_EXECUTION_FAILED',
        };

        await agent.sendCommandResult(failed, undefined, target.proposal.runId);
      } catch {
        // If delivery truly fails, the daemon timeout guard provides the fallback.
      }
      setReview({ ...target, status: 'failed', error: caught instanceof Error ? caught.message : t('canvas:useCanvasProposals.canvasModificationFailed') });
    } finally {
      await canvas.finishProposal?.().catch(() => undefined);
    }
  };
  const executeProposalRef = useRef(executeProposal);

  executeProposalRef.current = executeProposal;

  const applyProposal = async (): Promise<void> => {
    if (review) {
      if (review.rejectionRequested) {
        await rejectProposal(review);
      } else {
        await executeProposal(review);
      }
    }
  };

  useEffect(() => {
    const proposal = agent.proposal;

    if (!proposal || !canvas.bridge || proposal.runId !== agent.activeRun?.runId) {
      setReview(current => current?.retryable && agent.activeRun?.runId === current.proposal.runId ? current : undefined);

      return;
    }
    if (handledProposalsRef.current?.runId !== proposal.runId) {
      handledProposalsRef.current = { runId: proposal.runId, proposalIds: new Set() };
    }
    if (handledProposalsRef.current.proposalIds.has(proposal.proposalId)) {
      return;
    }
    handledProposalsRef.current.proposalIds.add(proposal.proposalId);
    let mounted = true;

    setReview({ proposal, status: 'validating' });
    void canvas.bridge.validate(proposal).then(validation => {
      if (!mounted) {
        return;
      }
      const nextReview: ProposalReviewState = { proposal, validation, status: validation.status };

      setReview(nextReview);
      if (validation.status === 'valid' && !validation.requiresConfirmation) {
        void executeProposalRef.current(nextReview);
      } else if (validation.status === 'stale' || validation.status === 'rejected' || validation.status === 'unsupported') {
        void executeProposalRef.current(nextReview);
      }
    }).catch(() => {
      if (mounted) {
        setReview({ proposal, status: 'rejected', error: t('canvas:useCanvasProposals.unableToVerifyThisCanvasModification') });
      }
    });

    return () => {
      mounted = false;
    };
  }, [agent.proposal, agent.activeRun?.runId, canvas.bridge]);

  async function rejectProposal (target: ProposalReviewState | undefined = review): Promise<void> {
    if (!target) {
      return;
    }
    let result = target.rejectionResult;

    setReview({ ...target, rejectionRequested: true, status: 'applying' });
    try {
      if (!result) {
        if (!canvas.bridge) {
          throw new Error('Canvas is not ready.');
        }
        const snapshot = await canvas.bridge.getSnapshot();

        result = { proposalId: target.proposal.proposalId, status: 'rejected', previousCanvasRevision: snapshot.canvasRevision, canvasRevision: snapshot.canvasRevision, commands: target.proposal.commands.map(command => ({ commandInstanceId: command.commandInstanceId, status: 'rejected', errorCode: 'USER_REJECTED' })), affectedElementIds: [], snapshot, errorCode: 'USER_REJECTED' };
      }
      await agent.sendCommandResult(result, undefined, target.proposal.runId);
      setReview({ ...target, rejectionRequested: true, rejectionResult: result, status: 'rejected', retryable: false, error: undefined });
    } catch (caught) {
      setReview({ ...target, rejectionRequested: true, rejectionResult: result, status: 'failed', retryable: true, error: caught instanceof Error ? caught.message : t('canvas:useCanvasProposals.failedToSubmitRejectionResult') });
    }
  }

  const clearReview = (): void => setReview(undefined);

  return { review, applyProposal, rejectProposal, clearReview };
}
