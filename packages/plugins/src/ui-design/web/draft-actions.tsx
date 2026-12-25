import { useState } from 'react';
import { uiDesign } from '../manifest.js';
import type { ComposerActions, DesignSession } from './composer.js';

type Message =
  | 'canvas:uiDesignCard.designSpecification'
  | 'canvas:useUiDesign.unfinishedDesignDraftsCannotBeDiscarded'
  | 'chat:chatComposer.continue'
  | 'chat:chatComposer.continueWithUnfinishedUiDesignDraft'
  | 'chat:chatComposer.continuing'
  | 'chat:chatComposer.desktop'
  | 'chat:chatComposer.giveUp'
  | 'chat:chatComposer.givingUp'
  | 'chat:chatComposer.interactivePrototype'
  | 'chat:chatComposer.mobilePhone'
  | 'chat:chatComposer.thereIsUnfinishedUiDesign'
  | 'chat:chatComposer.unableToContinueWithUnfinishedDesignDraft'
  | 'chat:chatComposer.unfinishedUiDesignDraft'
  | 'chat:chatComposer.visualDraft';

export interface RecoveryHost {
  useLocale(): unknown;
  t(key: Message): string;
}

export function createDraftActions({ t, useLocale }: RecoveryHost) {
  function DraftActions(props: ComposerActions & Pick<DesignSession, 'recoverableUIWorkflows' | 'onAbandonUIWorkflow'>) {
    useLocale();
    const [abandoningWorkflowId, setAbandoningWorkflowId] = useState<string>();
    const [resumingWorkflowId, setResumingWorkflowId] = useState<string>();
    const [recoveryError, setRecoveryError] = useState<Error | Message>();
    const resumeWorkflow = async (workflowId: string): Promise<void> => {
      setResumingWorkflowId(workflowId);
      setRecoveryError(undefined);
      try {
        await props.onSend(t('chat:chatComposer.continueWithUnfinishedUiDesignDraft'), [], { kind: 'plugin', pluginId: uiDesign.id, action: 'resume', input: { workflowId } });
      } catch (caught) {
        setRecoveryError(caught instanceof Error ? caught : 'chat:chatComposer.unableToContinueWithUnfinishedDesignDraft');
      } finally {
        setResumingWorkflowId(undefined);
      }
    };
    const abandonWorkflow = async (workflowId: string): Promise<void> => {
      setAbandoningWorkflowId(workflowId);
      setRecoveryError(undefined);
      try {
        await props.onAbandonUIWorkflow(workflowId);
      } catch (caught) {
        setRecoveryError(caught instanceof Error ? caught : 'canvas:useUiDesign.unfinishedDesignDraftsCannotBeDiscarded');
      } finally {
        setAbandoningWorkflowId(undefined);
      }
    };

    if (!props.recoverableUIWorkflows.length) { return null; }

    return <div className='composer-ui-recovery' aria-label={t('chat:chatComposer.unfinishedUiDesignDraft')}>
      <span className='composer-ui-recovery-title'>{t('chat:chatComposer.thereIsUnfinishedUiDesign')}</span>
      {props.recoverableUIWorkflows.map(workflow => <div className='composer-ui-recovery-item' key={workflow.workflowId}>
        <span>{workflow.output === 'image' ? t('chat:chatComposer.visualDraft') : workflow.output === 'design-system' ? t('canvas:uiDesignCard.designSpecification') : t('chat:chatComposer.interactivePrototype')} · {workflow.device === 'mobile' ? t('chat:chatComposer.mobilePhone') : t('chat:chatComposer.desktop')}</span>
        <button type='button' disabled={!props.canSend || props.active || Boolean(resumingWorkflowId)} onClick={() => {
          void resumeWorkflow(workflow.workflowId);
        }}>{resumingWorkflowId === workflow.workflowId ? t('chat:chatComposer.continuing') : t('chat:chatComposer.continue')}</button>
        <button type='button' disabled={props.active || Boolean(abandoningWorkflowId)} onClick={() => {
          void abandonWorkflow(workflow.workflowId);
        }}>{abandoningWorkflowId === workflow.workflowId ? t('chat:chatComposer.givingUp') : t('chat:chatComposer.giveUp')}</button>
      </div>)}
      {recoveryError !== undefined && <span role='alert'>{recoveryError instanceof Error ? recoveryError.message : t(recoveryError)}</span>}
    </div>;
  }

  return DraftActions;
}
