import { IgnoredInteractionError } from '../ignored-interaction-error';
import { COMMAND_TARGET_ID_EXTRACTORS } from './register-commands';
import type { RegisterCommandsContext } from './register-commands';
import type { WiringContext } from './wiring-context';
import { getCommandSyncSource } from '../../core';
import type { Command, HistoryOperation } from '../../core';

/**
 * @internal
 * Register the built-in command and configure synchronization and event forwarding after command execution and historical changes.
 * @param ctx Wiring context after core services have been assembled
 * @param register Register commands based on editor variants.
 */
export function setupCommands (ctx: WiringContext, register: (context: RegisterCommandsContext) => void): void {
  ctx.command.setCommandGuard((commandId, args) => {
    const ignored = ctx.preferences.page.ignoredInteractionNames;

    if (ignored.length === 0) { return; }
    for (const id of COMMAND_TARGET_ID_EXTRACTORS[commandId]?.(args) ?? []) {
      const item = ctx.item.getArtisItem(id);

      if (item && ignored.includes(item.name)) {
        throw new IgnoredInteractionError(commandId, id, item.name);
      }
    }
  });
  register({
    commandService: ctx.command,
    /** Delay reading of completed assembly elements. */
    getItemService: () => ctx.item,
    store: ctx.store,
    /** Delay reading of the current selection held by Editor2D. */
    getSelection: () => ctx.editor2D.getSelection(),
    /** Delay reading from Editor2D's GizmoManager. */
    getGizmoManager: () => ctx.editor2D.getGizmoManager(),
    viewService: ctx.view,
    /** Delay reading of the host state manager. */
    getStateManager: () => ctx.states,
    /** Read elements and create Gizmo using the current creation type. */
    getItemCreateType: () => ctx.stateGizmos.itemCreateType,
    /**
     * Update the type of the Gizmo that is created.
     * @param value New Element Creation Type
     */
    setItemCreateType: value => {
      ctx.stateGizmos.itemCreateType = value;
    },
    /**
     * Subscribe to the host element creation event and return the cancellation function.
     * @param listener Receive listener for the created element type and ID.
     */
    subscribeItemCreated: listener => ctx.on('item.create', listener),
    /**
     * Subscribe to the host destruction event, returning the unregistration function.
     * @param listener The cleanup callback to be executed when the host is destroyed.
     */
    subscribeDispose: listener => ctx.on('artis.dispose', listener),
    assetImportService: ctx.assetImport,
  });
  const persistence = ctx.commandPersistence;
  const publish = (command?: Command, source = getCommandSyncSource(command)): void => {
    if (ctx.disposed || source === 'skip') { return; }
    try {
      if (source === 'player') { ctx.item.syncAllItemsFromPlayer(); }
      persistence?.sync();
      ctx.emit('scene.datachange', { items: [...ctx.store.items], ruler: ctx.store.ruler });
    } catch (error) {
      ctx.command.reportError(error, 'command-execute', command?.commandId ?? 'scene.sync');
    }
  };

  ctx.command.setAfterExecute(publish);
  ctx.history.addOnChange((operation: HistoryOperation) => {
    if (operation.type === 'undo' || operation.type === 'redo') { publish(operation.command); }
    ctx.emit('history.change', operation);
  });

  ctx.command.onCommandLifecycle(({ completion, command, phase, rawCompletion }) => {
    const target = persistence?.target();
    // The delayed command that succeeds is unified to be re-written by `afterExecute`. On failure, the part that has taken effect must still be saved.
    const deferCommit = phase === 'execute' && command.deferHistoryUntilCompletion === true;
    let failed = false;

    if (deferCommit) { void rawCompletion?.catch(() => { failed = true; }); }
    void completion.then(({ mutations, deferredMutations }) => {
      if (ctx.disposed || target !== persistence?.target()) { return; }
      if (deferCommit ? failed && mutations.length > 0 : deferredMutations.length > 0) { publish(command); }
      for (const mutation of mutations) {
        if (mutation.type === 'item.property') {
          ctx.emit('item.propertychange', {
            id: mutation.itemId,
            propertyKeys: mutation.propertyKeys,
          });
        }
      }
    }).catch((error: unknown) => ctx.command.reportError(error, 'command-execute', command.commandId));
  });
}
