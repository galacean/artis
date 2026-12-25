import type { RunTask } from '@galacean/artis-app-protocol';

export function createTaskContext(task: RunTask) {
  if (task.kind === 'agent') {
    const { pluginPreferences, kind, regenerateExport } = task;
    const identity = { kind, regenerateExport: regenerateExport && { format: regenerateExport.format, itemIds: regenerateExport.itemIds } };

    return { pluginPreferences: pluginPreferences ?? null, task: identity };
  }

  return { pluginPreferences: null, task };
}
