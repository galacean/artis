import { DEFAULT_TASK_TYPE_ID } from '../composer/task-types';
import type { ComposerMode } from '../composer/task-types';

export const TASK_TYPE_KEY = 'artis.home.task-type';

export function readTaskType (): ComposerMode {
  try {
    const stored = globalThis.sessionStorage.getItem(TASK_TYPE_KEY);

    return stored ?? DEFAULT_TASK_TYPE_ID;
  } catch {
    return DEFAULT_TASK_TYPE_ID;
  }
}
