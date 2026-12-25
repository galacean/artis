import { previousMessages } from '@galacean/artis-app-server/runtime';
import type { AgentRuntimeStartInput } from '@galacean/artis-app-server/runtime';

/** Stable instructions are delivered once by thread/start. */
export function createCodexAppServerPrompt (input: AgentRuntimeStartInput, turnContext: string, resumed: boolean): string {
  const history = resumed ? [] : previousMessages(input);
  const transcriptText = history.length ? `Conversation transcript:\n${JSON.stringify(history)}` : '';
  const oneShot = input.hiddenInstruction ?? '';
  const imageNote = input.attachments?.some(attachment => attachment.mimeType.startsWith('image/'))
    ? 'Visual attachment note: use only visual details that are actually visible or explicitly described in the attachment metadata.'
    : '';

  return [
    transcriptText,
    turnContext,
    oneShot,
    imageNote,
    `User request:\n${input.message}`,
  ].filter(Boolean).join('\n\n');
}
