import { setTimeout as delay } from 'node:timers/promises';
/** POSIX runtimes start an owned process group, including ordinary shell descendants. */
export function managedProcessAlive(pid: number): boolean {
  try {
    process.kill(process.platform === 'win32' ? pid : -pid, 0);

    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}
export function signalManagedProcess(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(process.platform === 'win32' ? pid : -pid, signal);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') {
      throw error;
    }
  }
}
export async function stopManagedProcess(pid: number): Promise<void> {
  if (!managedProcessAlive(pid)) {
    return;
  }
  signalManagedProcess(pid, 'SIGTERM');
  for (let attempt = 0; attempt < 40; attempt++) {
    if (!managedProcessAlive(pid)) {
      return;
    }
    if (attempt === 20) {
      signalManagedProcess(pid, 'SIGKILL');
    }
    await delay(50);
  }
  if (managedProcessAlive(pid)) {
    throw new Error('The Agent process group did not stop; its workspace remains blocked.');
  }
}
