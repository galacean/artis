import type { DesignConsultation } from '@galacean/artis-plugins/ui-design/server/consultation';
import type { PluginServices, RunService } from '@galacean/artis-app-server/plugin';
import type { PluginHost } from '@galacean/artis-app-server/plugin-host';
import { workflowHooks } from '@galacean/artis-plugins/ui-design/server/index';
import { UIContributions } from '@galacean/artis-plugins/ui-design/server/contributions';
import type { UIWorkflowService } from '@galacean/artis-plugins/ui-design/server/workflow-service';
import { uiDesign } from '@galacean/artis-plugins/ui-design/manifest';

type Workflow = Pick<UIWorkflowService, 'start' | 'resume' | 'terminateForRun' | 'findWorkflowIdForRun' | 'readProjectContext' | 'getHTMLCreativeSessionId' | 'cancelConversation'>;
const instances = new WeakMap<RunService, UIContributions>();

export function adapterFor(service: RunService) { return instances.get(service)!; }

export function workflowFixture(runService: () => RunService, workflow: Workflow, media: unknown = {}) {
  const services = { get runs() { return runService(); }, media, consultation: { ensureUIExecutionContext: () => undefined }, ui: workflow } as unknown as PluginServices & { ui: UIWorkflowService; consultation: DesignConsultation };
  const adapter = new UIContributions(services);
  const instance = workflowHooks(services, services.ui, adapter, services.consultation);

  return {
    acquire: () => instances.set(runService(), adapter), end: () => {}, skills: () => undefined,
    entries: () => [{ manifest: uiDesign, instance }],
    instructions: () => uiDesign.instructions,
  } as unknown as PluginHost;
}
