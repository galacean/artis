import { loadBuiltInSkills } from '@galacean/artis-app-server/testing';
import type { AgentRuntimeLaunchContext } from '@galacean/artis-app-server/runtime';

const catalog = loadBuiltInSkills();

export async function createTestLaunchContext (projectCwd = process.cwd()): Promise<AgentRuntimeLaunchContext> {
  return { builtInSkills: await catalog, projectCwd };
}
