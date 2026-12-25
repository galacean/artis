import type { RunSSEEvent } from '@galacean/artis-app-protocol';
import type { MessageStore } from '../storage/message-store.js';

export class EventMaterializer {
  constructor (
    private readonly messages: MessageStore,
    private readonly eventsForRun: (runId: string) => Promise<RunSSEEvent[]>,
  ) { }

  async record (event: RunSSEEvent): Promise<void> {
    if (event.type === 'agent' && event.payload.type === 'interaction_resolved') {
      this.messages.recordInteractionResolution(event);

      return;
    }
    if (event.type !== 'end') {
      return;
    }
    const events = await this.eventsForRun(event.runId);

    this.messages.materializeTerminal(event.runId, event.payload.reason, events);
  }
}
