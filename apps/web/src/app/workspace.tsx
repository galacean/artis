import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import type { AssetAttachment, CanvasDocumentResponse, ConversationSummary, RunTask } from '@galacean/artis-app-protocol';
import { useWorkspaceCanvas, useWorkspaceSession } from './workspace-plugins';
import { PluginBlocks } from '../features/plugins/session';
import { usePackageCards } from '../features/code-workspace/use-package-cards';
import { ProjectPluginPackages } from '../features/code-workspace/plugin-package-card';
import { PluginSettings } from '../features/settings/plugin-settings';
import type { ComposerMode } from '../features/composer/task-types';
import { usePlugins } from '../shared/plugins';
import { translate as t, LocalizedError, displayProjectTitle, displayConversationTitle, useLocale } from '../shared/i18n/react';
import { Icon } from '../components/icon';
import { appPath } from '../shared/app-path';
import { projectHref } from './routes';
import { ArtisCanvas } from '../features/canvas/artis-canvas';
import { useArtisCanvasBridge } from '../features/canvas/use-artis-canvas-bridge';
import { CanvasExportDialog } from '../features/canvas/canvas-export-dialog';
import { useAgentCanvasRequests } from '../features/canvas/use-agent-canvas-requests';
import { useCanvasProposals } from '../features/canvas/use-canvas-proposals';
import { ChatPane } from '../features/chat/chat-pane';
import { AppClient } from '../shared/api/app-client';
import { SettingsDialog, useRunNotifications, useRuntimeSettings } from '../features/settings';
import type { SettingsSection } from '../features/settings';
import { ProposalReview } from '../features/chat/proposal-review';
import { MediaProvidersContent } from '../features/chat/media-providers-panel';
import { GeneralSettings } from '../features/settings/general-settings';
import { OpenWithSettings } from '../features/settings/open-with-settings';
import { AboutSettings } from '../features/settings/about-settings';
import { ProviderProfilesContent } from '../features/chat/provider-profiles-panel';
import { useAgentRun } from '../features/chat/use-agent-run';
import type { ExecutionControls } from '../features/composer';
import { composerCatalog } from '../features/composer';
import { projectFile } from '../shared/project-file';
import type { CanvasElementReference } from '../features/chat/model/canvas-element-reference';
import { dedupeCanvasElementRefs } from '../features/chat/model/canvas-element-reference';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '../shared/preferences-schema';
import { readBrowserPreferences, writeBrowserPreferences } from '../shared/preferences-store';
import { usePendingLaunch } from '../features/session/use-pending-launch';
import { prepareRunAttachments } from '../shared/upload-attachments';
import { resolveRunRuntime } from '../shared/resolve-run-runtime';
import { RenameProjectDialog, useProject, useProjectPresence } from '../features/projects';
import { publishProjectEvent } from '../features/projects/project-events';
import { AppHeader } from './app-header';
import { BrandMenu } from './brand-menu';
import { ProjectUnavailable } from './project-unavailable';
import { AnnotationContext, useAnnotationSession } from '../features/annotations/session';
import type { Batch } from '../features/annotations/session';

type MobilePanel = 'canvas' | 'chat'

export type ReadyWorkspace = { project: import('@galacean/artis-app-protocol').ProjectRecord; conversation: ConversationSummary; conversations: ConversationSummary[]; canvas: CanvasDocumentResponse<import('@galacean/artis').ItemSchema> }

const SAVE_STATUS_KEYS = { loading: 'app:workspace.loading', dirty: 'app:workspace.notSaved', saved: 'app:workspace.saved', failed: 'app:workspace.savingFailed' } as const;

const client = new AppClient();
const WorkspaceDocumentEditor = lazy(() => import('../features/code-workspace/document-editor').then(module => ({ default: module.WorkspaceDocumentEditor })));

export function Workspace ({ initial }: { initial: ReadyWorkspace }): React.JSX.Element {
  useLocale();
  const [conversationId, setConversationId] = useState(initial.conversation.id);
  const [conversations, setConversations] = useState(initial.conversations);
  const { project: currentProject, rename: renameCurrentProject } = useProject(initial.project.id, initial.project);
  const projectPresence = useProjectPresence(initial.project.id);
  const projectTitle = displayProjectTitle(currentProject ?? initial.project, t);
  const createProject = async (): Promise<string> => {
    const { project } = await client.createProject({ titleSource: 'default', title: '' });

    publishProjectEvent({ type: 'changed', projectId: project.id });

    return project.id;
  };
  const [renameProjectOpen, setRenameProjectOpen] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>('canvas');
  const packages = usePackageCards();
  const [configurePlugin, setConfigurePlugin] = useState<string>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('model');
  const [canvasElementRefs, setCanvasElementRefs] = useState<CanvasElementReference[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [editingWork, setEditingWork] = useState<Pick<import('@galacean/artis').ItemSchema, 'id' | 'name' | 'extension'>>();

  useEffect(() => {
    const edit = (event: Event): void => { setEditingWork((event as CustomEvent).detail); };

    window.addEventListener('artis:edit-work', edit);

    return () => window.removeEventListener('artis:edit-work', edit);
  }, []);
  const [composerMode, setComposerMode] = useState<ComposerMode>('agent');

  // Reset canvas element references when the conversation changes so stale refs
  // are not silently forwarded into an unrelated conversation.
  useEffect(() => {
    setCanvasElementRefs([]);
  }, [conversationId]);

  const agent = useAgentRun(initial.project.id, conversationId, projectPresence === 'present');
  const runtimeSettings = useRuntimeSettings();
  const notificationPreferences = readBrowserPreferences().notifications ?? DEFAULT_NOTIFICATION_PREFERENCES;

  useRunNotifications(agent.connectionState, notificationPreferences);

  const { runtimeId, providerProfileId, runtimeModelByRuntime, chooseProviderProfile, chooseRuntime, chooseRuntimeModel } = runtimeSettings;
  const [canvasLocked, setCanvasLocked] = useState(false);
  const workspaceCanvasLocked = canvasLocked || projectPresence === 'gone';
  const adapters = useWorkspaceCanvas(initial.project.id);
  const canvas = useArtisCanvasBridge(initial.project.id, conversationId, initial.canvas, workspaceCanvasLocked, projectPresence === 'gone', adapters.contributions, packages.mount);
  const canvasCount = Math.max(1, canvas.collaboration?.peers ?? 0);
  const openNextCanvasLabel = t('app:workspace.openNextCanvas', { value1: canvasCount + 1 });
  const { review, applyProposal, rejectProposal, clearReview } = useCanvasProposals(agent, canvas);
  const proposalInFlight = review?.status === 'validating' || review?.status === 'applying';

  // Lock the canvas only during proposal validation/application to avoid conflicts with baseCanvasRevision.
  useEffect(() => {
    setCanvasLocked(proposalInFlight);
  }, [proposalInFlight]);
  const session = useWorkspaceSession({
    projectId: initial.project.id, conversationId, messages: agent.messages,
    activeRunId: agent.activeRun?.runId, canvas, present: projectPresence === 'present',
  }, adapters);

  useAgentCanvasRequests(agent, canvas);

  useEffect(() => {
    if (workspaceCanvasLocked) {
      setExportOpen(false);
    }
  }, [workspaceCanvasLocked]);
  // Prevent switching away only while awaiting canvas results or applying a proposal; other runs can continue in the background.
  const switchBlocked = agent.activeRun?.status === 'awaiting_command_result' || proposalInFlight;

  const refreshConversations = useCallback(async (): Promise<void> => {
    setConversations((await client.getConversations(initial.project.id)).conversations);
  }, [initial.project.id]);

  useEffect(() => {
    void refreshConversations().catch(() => undefined);
  }, [agent.connectionState, refreshConversations]);
  const selectConversation = async (nextId: string): Promise<void> => {
    if (switchBlocked || nextId === conversationId) {
      return;
    }
    await canvas.flushCanvasSave();
    setConversationId(nextId);
    clearReview();
    writeBrowserPreferences({ activeConversationByProject: { ...readBrowserPreferences().activeConversationByProject, [initial.project.id]: nextId } });
  };

  const startConversation = async (): Promise<void> => {
    if (switchBlocked) {
      return;
    }
    await canvas.flushCanvasSave();
    const created = (await client.createConversation(initial.project.id, { titleSource: 'default', title: '' })).conversation;

    setConversations(current => [created, ...current]);
    setConversationId(created.id);
    clearReview();
    writeBrowserPreferences({ activeConversationByProject: { ...readBrowserPreferences().activeConversationByProject, [initial.project.id]: created.id } });
  };

  const deleteConversation = async (deletedId: string): Promise<void> => {
    await client.deleteConversation(initial.project.id, deletedId);
    let next = conversations.filter(item => item.id !== deletedId);

    if (next.length === 0) {
      next = [(await client.createConversation(initial.project.id, { titleSource: 'default', title: '' })).conversation];
    }
    setConversations(next);
    if (deletedId === conversationId) {
      await selectConversation(next[0].id);
    }
  };

  const runtime = resolveRunRuntime({ runtimeId, providerProfileId, runtimeModelByRuntime }, runtimeSettings.runtimes);
  const finishSend = (task: RunTask) => {
    setCanvasElementRefs(current => current.filter(ref => !canvasElementRefs.includes(ref)));
    session.afterSend?.(task);
  };
  const send = async (message: string, files: File[], task: RunTask = { kind: 'agent' }, uploadedAttachments?: AssetAttachment[], batch?: Batch): Promise<void> => {
    const canvasElementIds = [...new Set([...canvasElementRefs.map(ref => ref.id), ...(batch?.annotations.notes.flatMap(note => note.elementIds) ?? [])])];

    if (canvasElementIds.length > 100) { throw new LocalizedError('chat:mark.many'); }
    const existing = [...(uploadedAttachments ?? []), ...canvasElementRefs.flatMap(ref => ref.attachment ? [ref.attachment] : [])];
    const attachments = await prepareRunAttachments(client, initial.project.id, files, existing, !!batch?.preview);
    const capture = await canvas.captureForRun();

    batch?.beginSend();
    const ok = await agent.send(
      message.trim(),
      runtime.runtimeId,
      capture,
      runtime.providerProfileId,
      runtime.runtimeModel,
      attachments.length ? attachments : undefined,
      canvasElementIds.length ? canvasElementIds : undefined,
      task.kind,
      task,
      batch,
    );

    if (!ok) {
      throw new LocalizedError('app:workspace.generationTaskFailedToStartTryAgain');
    }
    finishSend(task);
    try {
      await refreshConversations();
    } catch (error) {
      if (!(error instanceof TypeError)) {
        throw error;
      }
      await runtimeSettings.refreshDaemon();
    }
  };

  const annotations = useAnnotationSession(initial.project.id, conversationId, canvas, () => setMobilePanel('canvas'),
    (message, files, task, batch) => send(message, files, task, undefined, batch), agent,
    { runtime, mode: composerMode, references: canvasElementRefs.map(ref => [ref.id, ref.attachment?.path]) }, finishSend);
  const runtimeAvailable = runtimeSettings.runtimes.some(runtime => runtime.runtimeId === runtimeId && runtime.available);
  const canSend = projectPresence === 'present' && canvas.status === 'ready' && Boolean(canvas.snapshot) && runtimeSettings.daemonOnline && runtimeAvailable && (runtimeId !== 'openai' || Boolean(providerProfileId));

  const { catalog, loading: loadingPlugins } = usePlugins();

  usePendingLaunch(initial.project.id, canSend && !loadingPlugins, async launch => {
    const mode = composerCatalog(catalog).find(launch.agentId);
    const pluginPreferences = mode.id !== 'agent' && launch.pluginPreferences?.[mode.id]
      ? { [mode.id]: launch.pluginPreferences[mode.id] } : undefined;

    setComposerMode(mode.id);
    await send(launch.message, [], { kind: 'agent', pluginPreferences }, launch.attachments);
  });

  const executionControls: ExecutionControls = {
    runtimeId,
    runtimes: runtimeSettings.runtimes,
    providerProfileId,
    providerProfiles: runtimeSettings.providerProfiles,
    daemonOnline: runtimeSettings.daemonOnline && projectPresence === 'present',
    onRuntimeChange: chooseRuntime,
    onProviderProfileChange: chooseProviderProfile,
    onRefreshRuntimes: runtimeSettings.refreshDaemon,
    onOpenSettings: () => {
      setSettingsSection('model'); setSettingsOpen(true);
    },
  };

  return (
    <main className='app-shell'>
      <ProjectPluginPackages projectId={initial.project.id} cards={packages.cards} manage={id => {
        setConfigurePlugin(id);
        setSettingsSection('plugins');
        setSettingsOpen(true);
      }}>
      <AppHeader leading={<><BrandMenu onNewProject={createProject} projectId={projectPresence === 'present' ? initial.project.id : undefined} /><div className={`header-status is-${canvas.saveStatus}`} data-tooltip={projectPresence === 'gone' ? t('app:workspace.deleted') : canvas.error ?? t(SAVE_STATUS_KEYS[canvas.saveStatus])} aria-label={projectPresence === 'gone' ? t('app:workspace.deleted') : canvas.error ?? t(SAVE_STATUS_KEYS[canvas.saveStatus])}><span className={`status-dot${canvas.saveStatus === 'saved' && projectPresence === 'present' ? ' is-ready' : ''}`} />{projectPresence === 'gone' ? t('app:workspace.deleted') : canvas.saveStatus === 'failed' && <button type='button' data-tooltip={t('app:workspace.retrySaving')} aria-label={t('app:workspace.retrySaving')} onClick={() => { void canvas.retrySave(); }}><Icon name='reload' /></button>}</div></>} title={<button type='button' className='document-title document-title-button' title={t('app:workspace.renameProject')} disabled={projectPresence === 'gone'} onClick={() => setRenameProjectOpen(true)}>{projectTitle}<Icon name='edit' size={13} /></button>} actions={<>
          {!runtimeSettings.daemonOnline && <span className='header-connection-notice' role='status'>{t('app:workspace.localServiceIsNotConnected')}</span>}
          <a
            className={`header-collaboration-status${canvas.collaboration && !canvas.collaboration.connected ? ' is-offline' : ''}`}
            href={projectHref(initial.project.id)}
            data-tooltip={openNextCanvasLabel}
            aria-label={openNextCanvasLabel}
            target='_blank' rel='noreferrer'>
            {canvasCount}
          </a>
          <a
            className='header-settings-button'
            href={appPath('session-trace.html')}
            data-tooltip={t('app:workspace.sessionFullLinkDebugging')}
            aria-label={t('app:workspace.openSessionFullLinkDebugging')}
            target='__blank'>
            <Icon name='field-time' />
          </a>
          <button type='button' className='header-settings-button' data-tooltip={t('app:workspace.setting')} aria-label={t('app:workspace.openSettings')} onClick={() => {
            setSettingsSection('model'); setSettingsOpen(true);
          }}><Icon name='settings' /></button>
        </>} />
      {renameProjectOpen && <RenameProjectDialog project={currentProject ?? initial.project} onCancel={() => setRenameProjectOpen(false)} onRename={async title => {
        await renameCurrentProject(title);
      }} />}
      {editingWork && <Suspense fallback={null}><WorkspaceDocumentEditor key={editingWork.id} projectId={initial.project.id} item={editingWork} onClose={() => setEditingWork(undefined)} /></Suspense>}
      <nav className='mobile-switcher' aria-label={t('app:workspace.workbenchView')}>
        <button type='button' className={mobilePanel === 'canvas' ? 'is-active' : ''} onClick={() => {
          setMobilePanel('canvas');
        }}>
          <Icon name='picture' />{t('app:workspace.canvas')}</button>
        <button type='button' className={mobilePanel === 'chat' ? 'is-active' : ''} onClick={() => {
          setMobilePanel('chat');
        }}>
          <Icon name='comment' />{t('app:workspace.dialogue')}</button>
      </nav>
      <AnnotationContext.Provider value={annotations}>
      <section className='workspace'>
        <section className={`canvas-pane${mobilePanel === 'canvas' ? ' is-mobile-active' : ''}`}>
          <ArtisCanvas
            projectId={initial.project.id}
            conversationId={conversationId}
            onManagePlugins={() => {
              setSettingsSection('plugins');
              setSettingsOpen(true);
            }}
            canRedo={canvas.canRedo}
            canUndo={canvas.canUndo}
            canvasRef={canvas.canvasRef}
            error={canvas.error}
            locked={workspaceCanvasLocked}
            onAutoLayout={canvas.autoLayout}
            onFitAll={canvas.fitAll}
            onFitSelected={canvas.fitSelected}
            onRedo={canvas.redo}
            onSetZoom={canvas.setZoom}
            onUndo={canvas.undo}
            onZoomBy={canvas.zoomBy}
            status={canvas.status}
            zoom={canvas.zoom}
            bridge={canvas}
            onExport={() => {
              setExportOpen(true);
            }}
            onAddToChat={(_ids, schemas) => {
              const newRefs = schemas.filter(s => s.id).map(s => ({ id: s.id!, name: s.name, type: s.type, thumbnailURL: undefined, attachment: projectFile(s) }));

              if (newRefs.length > 0) {
                setCanvasElementRefs(prev => dedupeCanvasElementRefs([...prev, ...newRefs]).slice(0, 100));
              }
            }} />
        </section>
        <aside className={`chat-slot${mobilePanel === 'chat' ? ' is-mobile-active' : ''}`}>
          <PluginBlocks.Provider value={session.renderBlock}>
            <ChatPane
              onLocateWork={itemIds => {
                const found = canvas.locateItems(itemIds);

                if (found) { setMobilePanel('canvas'); }

                return found;
              }}
              agent={agent} canSend={canSend}
              canvasElementRefs={canvasElementRefs}
              conversations={conversations}
              currentConversationId={conversationId}
              switchBlocked={switchBlocked || annotations.sending}
              projectTitle={(conversation => conversation ? displayConversationTitle(conversation, t) : projectTitle)(conversations.find(item => item.id === conversationId))}
              execution={executionControls}
              composerMode={composerMode}
              composer={session.composer}
              onModeChange={setComposerMode}
              onNewConversation={() => { void startConversation(); }}
              canvasReady={canvas.status === 'ready'}
              onDeleteConversation={deleteConversation}
              onRemoveCanvasElementRef={id => {
                setCanvasElementRefs(current => current.filter(ref => ref.id !== id));
              }}
              onSwitchConversation={nextId => { void selectConversation(nextId); }}
              onSend={send}
              onSubmitInteractionResponse={async (interactionId, response) => {
                const capture = response.action === 'cancel' ? undefined : await canvas.captureForRun();

                await agent.submitInteractionResponse(interactionId, response, capture);
              }}
              proposalReview={review ? { runId: review.proposal.runId, retryable: review.retryable === true, node: <ProposalReview review={review} onApply={() => { void applyProposal(); }} onReject={() => { void rejectProposal(); }} /> } : undefined} />
          </PluginBlocks.Provider>
        </aside>
      </section>
      </AnnotationContext.Provider>
      {exportOpen && !workspaceCanvasLocked && canvas.getCanvasExportService() && (
        <CanvasExportDialog
          schemas={canvas.selectedItemSchemas}
          service={canvas.getCanvasExportService()!}
          selectionExport={session.selectionExport}
          onClose={() => {
            setExportOpen(false);
          }}
        />
      )}
      <SettingsDialog open={settingsOpen} activeSection={settingsSection} onSectionChange={setSettingsSection} onClose={() => {
        setSettingsOpen(false);
        setConfigurePlugin(undefined);
      }} contents={{
        general: health => <GeneralSettings health={health} />,
        plugins: <PluginSettings initialPlugin={configurePlugin} />,
        openWith: <OpenWithSettings />,
        model: <ProviderProfilesContent
              activeProfileId={providerProfileId}
              activeRuntimeId={runtimeId}
              daemonOnline={runtimeSettings.daemonOnline}
              localRuntimeModels={runtimeModelByRuntime}
              profiles={runtimeSettings.providerProfiles}
              runtimes={runtimeSettings.runtimes}
              onLocalRuntimeModelChange={chooseRuntimeModel}
              onSelect={chooseProviderProfile}
              onRuntimeChange={chooseRuntime}
              onLoadRuntimeModels={runtimeSettings.loadRuntimeModels}
              onRefreshRuntimes={runtimeSettings.refreshDaemon}
              onSave={runtimeSettings.saveProviderProfile}
              onLoadModels={async profileId => (await runtimeSettings.getProviderModels(profileId)).models} />,
        media: <MediaProvidersContent />,
        about: health => <AboutSettings health={health} />,
      }} />
      {projectPresence === 'gone' && <ProjectUnavailable reason='deleted' blocking />}
      </ProjectPluginPackages>
    </main>
  );
}
