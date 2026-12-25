import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { AgentRuntimeDescriptor } from '@galacean/artis-app-protocol';

export const descriptor: AgentRuntimeDescriptor = {
  kind: 'api',
  id: 'openai',
  displayName: 'OpenAI-compatible BYOK',
  protocolVersion: PROTOCOL_VERSION,
  capabilities: ['streaming', 'structured-tool-calls', 'canvas-command-proposals', 'canvas-host-tools', 'canvas-visual-input'],
};
