import { createRuntimeBootstrap } from '@galacean/artis-app-server/runtime';
import type { AgentRuntimeLaunchContext } from '@galacean/artis-app-server';

export function agyBootstrap (context: AgentRuntimeLaunchContext): string {
  return createRuntimeBootstrap(context, { nativeSkills: true, instructions: [
    'The MCP server named artis exposes the host tools. Use only those tools; do not execute project scripts, shell commands, or direct daemon HTTP requests. Native filesystem and command permissions are not granted.',
  ] });
}
