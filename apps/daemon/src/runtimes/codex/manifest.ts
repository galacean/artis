import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { AgentRuntimeAdapter } from '@galacean/artis-app-server';

export const manifest = {
  descriptor: {
    id: 'codex', kind: 'local-cli', displayName: 'Codex App Server', command: 'codex', priority: 10,
    icon: 'https://registry.npmmirror.com/@lobehub/icons-static-svg/latest/files/icons/codex-color.svg',
    protocolVersion: PROTOCOL_VERSION,
    capabilities: ['streaming', 'structured-tool-calls', 'canvas-command-proposals', 'canvas-host-tools', 'canvas-visual-input'],
  },
  preparation: { workspace: { provider: 'local', instructionFormat: 'AGENTS.md' }, builtInSkills: true },
} satisfies Pick<AgentRuntimeAdapter, 'descriptor' | 'preparation'>;
