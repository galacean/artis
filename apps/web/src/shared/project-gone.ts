export { ProjectGoneError } from '@galacean/artis-app-client';
const listeners = new Set<(projectId: string) => void>();

export function reportProjectGone (projectId: string): void {
  listeners.forEach(listener => listener(projectId));
}

export function subscribeProjectGone (listener: (projectId: string) => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}
