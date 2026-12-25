import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { PluginValues, RunTask } from '@galacean/artis-app-protocol';
import type { DesignSystemRef, UIProjectContextResponse, UIDesignSystemCatalogResponse, UIDesignSystemOption, UIRecoverableWorkflowSummary } from '../protocol.js';
import { uiDesign } from '../manifest.js';
import { createDesignControls } from './controls.js';
import type { ControlsHost, UIDesignDraft } from './controls.js';
import { createDraftActions } from './draft-actions.js';
import type { RecoveryHost } from './draft-actions.js';
import { createConversationTask, createUIDesignRequest } from './request.js';

type ModeContribution = { ready?: boolean; controls?: ReactNode; preferences?: Record<string, unknown> };

export type ComposerActions = {
  active: boolean;
  canSend: boolean;
  onSend(message: string, files: File[], task?: RunTask): Promise<void>;
};

export type DesignSession = {
  uiDesignDraft: UIDesignDraft;
  uiDesignSystems: UIDesignSystemOption[];
  recoverableUIWorkflows: UIRecoverableWorkflowSummary[];
  onAbandonUIWorkflow: (workflowId: string) => Promise<void>;
  uiDesignLoading: boolean;
  uiDesignError?: string;
  onUIDesignDraftChange: (draft: UIDesignDraft) => void;
};

export function useDesignSelection(projectId: string, conversationId: string, context?: UIProjectContextResponse) {
  return useDraft(projectId, conversationId, context?.config.defaults);
}

function useDraft(projectId: string, conversationId: string, defaults?: UIProjectContextResponse['config']['defaults']) {
  const [selection, setSelection] = useState<Partial<UIDesignDraft>>({});
  const resetDraft = useCallback(() => setSelection({}), []);

  useEffect(resetDraft, [projectId, conversationId, resetDraft]);
  const draft: UIDesignDraft = {
    output: defaults?.output === 'image' ? 'image' : 'html',
    device: defaults?.device ?? 'desktop',
    designSystem: defaults?.designSystem,
    ...selection,
  };
  // Preserve only the fields explicitly changed for this request. A new project default
  // can still reach other controls while the user is composing.
  const changeDraft = (next: UIDesignDraft): void => {
    setSelection(previous => ({
      ...previous,
      ...(next.output !== draft.output ? { output: next.output } : {}),
      ...(next.device !== draft.device || next.viewport !== draft.viewport ? { device: next.device, viewport: next.viewport } : {}),
      ...(next.designSystem !== draft.designSystem ? { designSystem: next.designSystem } : {}),
    }));
  };

  return { draft, resetDraft, changeDraft };
}

type Host = ControlsHost & RecoveryHost & {
  t(key: 'composer:useUiDesignSystems.unableToReadDesignSpecifications'): string;
  getUIDesignSystems(signal: AbortSignal): Promise<UIDesignSystemCatalogResponse>;
};

/** Bind the trusted UI Design entry once. No React callbacks travel in package JSON. */
export function createDesignComposer(host: Host) {
  const UIDesignControls = createDesignControls(host);
  const DraftActions = createDraftActions(host);

  type UIDesignSystemsState = {
    systems: UIDesignSystemOption[];
    defaultDesignSystem?: DesignSystemRef;
    loading: boolean;
    error?: string;
  }

  /** Load built-in design systems for the home page before a project exists. */
  function useUIDesignSystems (enabled: boolean): UIDesignSystemsState {
    const [state, setState] = useState<UIDesignSystemsState>({ systems: [], loading: enabled });

    useEffect(() => {
      if (!enabled) {
        return;
      }
      const controller = new AbortController();

      setState(current => ({ ...current, loading: true, error: undefined }));
      void host.getUIDesignSystems(controller.signal).then(catalog => {
        if (!controller.signal.aborted) {
          setState({ systems: catalog.designSystems, defaultDesignSystem: catalog.defaultDesignSystem, loading: false });
        }
      }).catch(caught => {
        if (!controller.signal.aborted) {
          setState({ systems: [], loading: false, error: caught instanceof Error ? caught.message : host.t('composer:useUiDesignSystems.unableToReadDesignSpecifications') });
        }
      });

      return () => controller.abort();
    }, [enabled]);

    return state;
  }

  function designMode(props: React.ComponentProps<typeof UIDesignControls>): ModeContribution {
    const task = createConversationTask(createUIDesignRequest(props.draft));

    return {
      ready: !props.loading,
      controls: <div className='ui-design-composer'><UIDesignControls {...props} /></div>,
      preferences: task.kind === 'agent' ? task.pluginPreferences : undefined,
    };
  }

  function HomeMode({ selected, defaults, children }: { selected: string; defaults?: PluginValues; children(slot: ModeContribution): ReactNode }) {
    const { systems, loading, error, defaultDesignSystem } = useUIDesignSystems(selected === uiDesign.id);
    const designSystem = systems.find(system => JSON.stringify(system.reference) === defaults?.designSystem)?.reference ?? defaultDesignSystem;
    const { draft, changeDraft } = useDraft('home', 'home', {
      device: defaults?.device === 'mobile' ? 'mobile' : 'desktop',
      output: defaults?.output === 'image' ? 'image' : 'html',
      designSystem,
    });

    return children(designMode({ active: false, draft, systems, loading, error, onDraftChange: changeDraft }));
  }

  function designSession(session: DesignSession, resetDraft: () => void) {
    return {
      composer: (actions: ComposerActions) => ({
        slots: {
          [uiDesign.id]: designMode({
            active: actions.active, draft: session.uiDesignDraft, systems: session.uiDesignSystems, loading: session.uiDesignLoading,
            error: session.uiDesignError, onDraftChange: session.onUIDesignDraftChange,
          }),
        },
        beforeInput: <DraftActions {...actions} recoverableUIWorkflows={session.recoverableUIWorkflows} onAbandonUIWorkflow={session.onAbandonUIWorkflow} />,
      }),
      afterSend(task: RunTask) {
        if (task.kind === 'agent' && task.pluginPreferences && Object.hasOwn(task.pluginPreferences, uiDesign.id)) { resetDraft(); }
      },
    };
  }

  return { HomeMode, designSession };
}
