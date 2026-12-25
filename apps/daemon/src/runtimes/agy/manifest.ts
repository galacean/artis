import { PROTOCOL_VERSION } from '@galacean/artis-agent-sdk/protocol';
import type { AgentRuntimeAdapter } from '@galacean/artis-app-server';

export const manifest = {
  descriptor: {
    id: 'agy', kind: 'local-cli', displayName: 'agy CLI', command: 'agy', priority: 20,
    icon: 'https://registry.npmmirror.com/@lobehub/icons-static-svg/latest/files/icons/antigravity-color.svg',
    protocolVersion: PROTOCOL_VERSION,
    capabilities: ['streaming', 'structured-tool-calls', 'canvas-command-proposals', 'canvas-host-tools', 'canvas-visual-input'],
  },
  preparation: { workspace: { provider: 'local', instructionFormat: 'AGENTS.md', toolsOnly: true }, builtInSkills: true },
} satisfies Pick<AgentRuntimeAdapter, 'descriptor' | 'preparation'>;
