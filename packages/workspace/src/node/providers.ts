import path from 'node:path';
import { WorkspaceClient } from '../client.js';
import type { WorkspaceConnection } from '../client.js';
import type { RuntimeState } from '../protocol.js';
import { WorkspaceError } from '../protocol.js';
import { startWorkspaceRuntime } from './runtime.js';
import type { WorkspaceRuntime } from './runtime.js';
import { scaffoldWorkspace } from './scaffold.js';
import { atomicWrite } from './files.js';
/** This identifier is used to distinguish between projects and their instance-specific workspaces. */
export type WorkspaceIdentity = {
  projectId: string;
  workspaceId: string;
};
/** The provider opens a workspace instance that is reused for subsequent runs and releases. */
export type WorkspaceHandle = WorkspaceIdentity & {
  provider: string;
  rootPath: string;
  externalId?: string;
  created: boolean;
};
/** The connection information provided at runtime matches the instance identifier. */
export type RuntimeHandle = {
  /** Provide only when the service process can directly access the workspace directory. */
  hostRootPath?: string;
  workspace: WorkspaceHandle;
  connection: WorkspaceConnection;
  instanceId: string;
};
/** Create an extension interface for customizing local or remote workspaces, responsible for opening workspaces, preparing runtime, and releasing resources. */
export interface WorkspaceProvider {
  /** Open the project or create a workspace using the project and workspace identifiers. */
  open(identity: WorkspaceIdentity): Promise<WorkspaceHandle>;
  /** Start the service before the application starts. */
  ensureRuntime(workspace: WorkspaceHandle): Promise<RuntimeHandle>;
  /** Stop the specified runtime without deleting workspace files. */
  stopRuntime(runtime: RuntimeHandle): Promise<void>;
  /** Get a snapshot of the current runtime state. */
  inspect(runtime: RuntimeHandle): Promise<RuntimeState>;
  /** Release the resources held by the current provider. */
  close?(): Promise<void>;
}
/** @hidden */
export function assertIdentity(identity: WorkspaceIdentity): void {
  if (![identity.projectId, identity.workspaceId].every(id => /^[A-Za-z0-9][A-Za-z0-9_-]{0,118}$/.test(id))) {
    throw new WorkspaceError('IDENTITY_INVALID', '无效的项目或工作区身份。');
  }
}
/** Open the workspace on the host file system and start the local runtime. */
export class LocalWorkspaceProvider implements WorkspaceProvider {
  private runtimes = new Map<string, WorkspaceRuntime>();
  private pending = new Map<string, Promise<WorkspaceRuntime>>();
  constructor(private readonly resolveRoot: (identity: WorkspaceIdentity) => string) { }
  async open(identity: WorkspaceIdentity): Promise<WorkspaceHandle> {
    assertIdentity(identity);
    const rootPath = path.resolve(this.resolveRoot(identity));

    const { created } = await scaffoldWorkspace(rootPath);

    return { ...identity, provider: 'local', rootPath, created };
  }
  async ensureRuntime(workspace: WorkspaceHandle): Promise<RuntimeHandle> {
    const key = `${workspace.projectId}/${workspace.workspaceId}`;
    let runtime = this.runtimes.get(key);

    if (runtime?.state().status === 'closed') {this.runtimes.delete(key); runtime = undefined;}

    if (!runtime) {
      let pending = this.pending.get(key);

      if (!pending) {
        pending = startWorkspaceRuntime({ root: workspace.rootPath, workspaceId: workspace.workspaceId });
        this.pending.set(key, pending);
      }
      try {
        runtime = await pending;
        this.runtimes.set(key, runtime);
      } finally {
        this.pending.delete(key);
      }
    }
    const connection = { baseUrl: runtime.url, token: runtime.token, resourceToken: runtime.resourceToken };

    await atomicWrite(path.join(workspace.rootPath, '.artis/connection.json'), JSON.stringify({ ...connection, instanceId: runtime.state().instanceId, pid: process.pid }));

    return { workspace, connection, hostRootPath: workspace.rootPath, instanceId: runtime.state().instanceId };
  }
  inspect(runtime: RuntimeHandle): Promise<RuntimeState> { return new WorkspaceClient(runtime.connection).state(); }
  async stopRuntime(runtime: RuntimeHandle): Promise<void> {
    const key = `${runtime.workspace.projectId}/${runtime.workspace.workspaceId}`;
    const current = this.runtimes.get(key);

    if (current?.state().instanceId !== runtime.instanceId) {
      throw new WorkspaceError('INSTANCE_CHANGED', '运行时已替换，拒绝停止。', 409);
    }
    await current.close();
    this.runtimes.delete(key);
  }
  async close(): Promise<void> { await Promise.all([...this.runtimes.values()].map(runtime => runtime.close())); this.runtimes.clear(); }
}
