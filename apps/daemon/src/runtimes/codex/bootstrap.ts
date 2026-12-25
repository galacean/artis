import { createRuntimeBootstrap } from '@galacean/artis-app-server/runtime';
import type { AgentRuntimeLaunchContext } from '@galacean/artis-app-server';

export function codexBootstrap (context: AgentRuntimeLaunchContext): string {
  return createRuntimeBootstrap(context, { nativeSkills: true, instructions: context.workspaceInstruction ? [
    context.workspaceInstruction,
    'Native filesystem and command tools may be used for file creation in this workspace. Use host-provided structured tools for Canvas, UI workflows, media, and built-in Skill references.',
  ] : [] });
}
