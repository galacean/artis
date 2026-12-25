export type ProjectEvent =
  | { type: 'changed'; projectId?: string }
  | { type: 'deleted'; projectId: string }

const CHANNEL_NAME = 'artis-projects';
const listeners = new Set<(event: ProjectEvent) => void>();
let channel: BroadcastChannel | undefined;

function receive (event: MessageEvent<unknown>): void {
  const value = event.data as Partial<ProjectEvent> | undefined;

  if (!value || !['changed', 'deleted'].includes(String(value.type)) || value.type === 'deleted' && typeof value.projectId !== 'string') {
    return;
  }
  listeners.forEach(listener => listener(value as ProjectEvent));
}

function getChannel (): BroadcastChannel {
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.addEventListener('message', receive);
  }

  return channel;
}

export function publishProjectEvent (event: ProjectEvent): void {
  listeners.forEach(listener => listener(event));
  getChannel().postMessage(event);
}

export function subscribeProjectEvents (listener: (event: ProjectEvent) => void): () => void {
  listeners.add(listener);
  getChannel();

  return () => {
    listeners.delete(listener);
  };
}
