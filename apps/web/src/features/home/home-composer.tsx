import { productConfig } from 'virtual:product-config';
import { TASK_TYPE_KEY } from './home-mode';
import { useModeContribution } from '../composer/use-mode-contribution';
import type { ModeContribution } from '../composer/task-types';
import { translate as t, useLocale } from '../../shared/i18n/react';
import { Icon } from '../../components/icon';
import { PillSelect } from '../../components/ui';
import { ComposerShell, useComposerState } from '../composer';
import type { ExecutionControls } from '../composer';
import type { LaunchProject } from './use-launch-project';

type HomeComposerProps = {
  execution: ExecutionControls;
  canLaunch: boolean;
  unavailableReason?: string;
  launchProject: LaunchProject;
  slots: Record<string, ModeContribution>;
  selectedMode: string;
  onModeChange: (mode: string) => void;
}

export function HomeComposer ({ execution, canLaunch, unavailableReason, launchProject, slots, selectedMode, onModeChange }: HomeComposerProps): React.JSX.Element {
  useLocale();
  const slot = useModeContribution(selectedMode, slots, false);
  const { modes, examples, find, mode } = slot;
  const TASK_TYPE_OPTIONS = modes.map(type => ({ value: type.id, label: type.label, icon: type.icon, description: type.description }));
  const state = useComposerState({ enabled: canLaunch && slot.valid, draftKey: 'home' });
  const taskTypeId = mode.id;

  const chooseTaskType = (next: string): void => {
    const type = find(next);

    onModeChange(type.id);
    try {
      globalThis.sessionStorage.setItem(TASK_TYPE_KEY, type.id);
    } catch {
      // Unavailable storage only loses persistence across refreshes; sending still works.
    }
  };
  const submit = (): void => {
    void state.submit(async (message, files) => {
      await launchProject(message, files, taskTypeId, slot.preferences);
      slot.reset();
    }, { clearOn: 'success' });
  };
  const fillExample = (example: typeof examples[number]): void => {
    chooseTaskType(example.taskTypeId);
    state.setMessage(t(example.promptKey));
    state.textareaRef.current?.focus();
  };
  const action = <button type='button' className='send-button' data-tooltip={t('home:homeComposer.createProjectAndSend')} data-tooltip-pos='top' aria-label={t('home:homeComposer.createProjectAndSend')} disabled={!state.canSubmit || !canLaunch || state.sending} onClick={submit}>
    {state.sending ? <Icon name='spinner' /> : <Icon name='send' />}
  </button>;
  const statusSlot = unavailableReason && <p className='home-composer-status' role='status'><Icon name='info-circle' />{unavailableReason}</p>;

  return (
    <section className='home-composer' aria-label={t('home:homeComposer.startCreating')}>
      <ComposerShell
        state={state}
        execution={execution}
        placeholder={mode.placeholder || t('home:homeComposer.describeWhatYouWantToCreateWith', { value1: productConfig.brand.name })}
        disabled={!execution.daemonOnline}
        attachmentDisabled={false}
        variant='hero'
        topSlot={statusSlot}
        leadingSlot={modes.length < 2 ? undefined : <PillSelect size='md' ariaLabel={t('chat:chatComposer.taskType')} value={taskTypeId} options={TASK_TYPE_OPTIONS} onChange={chooseTaskType} />}
        extraSlot={slot.controls}
        hasExtraSlot={Boolean(slot.controls)}
        action={action}
        onSubmit={submit}
        label={t('home:homeComposer.creationDescriptionFor', { value1: productConfig.brand.name })}
      />
      <div className='home-examples' aria-label={t('home:homeComposer.examplePrompt')}>
        {examples.map(example => (
          <button key={example.id} type='button' className='home-example' onClick={() => fillExample(example)}>{t(example.labelKey)}</button>
        ))}
      </div>
    </section>
  );
}
