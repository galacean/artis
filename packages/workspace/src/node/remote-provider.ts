import { WorkspaceClient } from '@galacean/artis-workspace/client';
import type { WorkspaceConnection } from '@galacean/artis-workspace/client';
import { WorkspaceError, parseJSON } from '@galacean/artis-workspace';
import type { RuntimeState } from '@galacean/artis-workspace';
import { assertIdentity } from '@galacean/artis-workspace/node';
import type {
  WorkspaceIdentity,
  WorkspaceHandle,
  RuntimeHandle,
  WorkspaceProvider,
} from '@galacean/artis-workspace/node';
import { WORKSPACE_PROTOCOL_VERSION } from '../protocol-version.js';
/** The interface for workspace operations when connecting to a remote execution environment. */
export interface RemoteWorkspaceClient {
  sandboxId?: string;
  homePath?: string;
  fs: {
    writeFile(path: string, content: string): Promise<void>;
    readFile(path: string): Promise<string>;
  };
  run(
    command: string,
    options?: {
      workingDirectory?: string;
      timeout?: number;
    },
  ): Promise<{
    output?: string;
    exitCode?: number;
  }>;
  getEndpoint(port: number): Promise<{
    endpoint: string;
    port: number;
    headers?: Record<string, string>;
  }>;
}
/** The connection details for the remote workspace, including the client and options to start. */
export type RemoteProviderOptions = {
  provider: string;
  allowedOrigins?: string[];
  allowedHosts?: string[];
  transportEnvelope?: boolean;
  pollIntervalMs?: number;
  connect(identity: WorkspaceIdentity): Promise<RemoteWorkspaceClient>;
  /** Install specified CLI tools and templates in the target environment without transmitting host file paths remotely. */
  bootstrap(client: RemoteWorkspaceClient, rootPath: string): Promise<{ created: boolean }>;
  /** The command to run a workspace in the target environment, such as `/opt/artis/bin/artis-workspace`. */
  executable?: string;
  rootPath(identity: WorkspaceIdentity, client: RemoteWorkspaceClient): string;
  port?: number;
  endpointUrl?(endpoint: string): string;
};
const quote = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;

/** By providing a workspace lifecycle similar to the local environment, remotely. */
export class RemoteWorkspaceProvider implements WorkspaceProvider {
  private clients = new Map<string, RemoteWorkspaceClient>();
  private pending = new Map<string, Promise<RuntimeHandle>>();
  constructor(private readonly options: RemoteProviderOptions) {}
  async open(identity: WorkspaceIdentity): Promise<WorkspaceHandle> {
    assertIdentity(identity);
    const client = await this.options.connect(identity);
    const rootPath = this.options.rootPath(identity, client);

    if (!rootPath.startsWith('/') || rootPath.split('/').some(part => part === '..') || rootPath.includes('\0')) {
      throw new WorkspaceError('ROOT_INVALID', '沙箱工作区需要绝对路径。');
    }
    const result = await client.run(`mkdir -p -- ${quote(rootPath)}`, { timeout: 10000 });

    if (result.exitCode) {
      throw new WorkspaceError('REMOTE_PREPARE_FAILED', '无法准备远程工作区。');
    }
    const { created } = await this.options.bootstrap(client, rootPath);

    this.clients.set(`${identity.projectId}/${identity.workspaceId}`, client);

    return { ...identity, provider: this.options.provider, rootPath, externalId: client.sandboxId, created };
  }
  async ensureRuntime(workspace: WorkspaceHandle): Promise<RuntimeHandle> {
    const key = `${workspace.projectId}/${workspace.workspaceId}`;
    let pending = this.pending.get(key);

    if (!pending) {
      pending = this.launchRuntime(workspace);
      this.pending.set(key, pending);
    }
    try {
      return await pending;
    } finally {
      if (this.pending.get(key) === pending) {
        this.pending.delete(key);
      }
    }
  }
  private async launchRuntime(workspace: WorkspaceHandle): Promise<RuntimeHandle> {
    const client = this.clients.get(`${workspace.projectId}/${workspace.workspaceId}`);

    if (!client) {
      throw new WorkspaceError('REMOTE_DISCONNECTED', '先打开远程工作区。');
    }
    const port = this.options.port ?? 0;
    const connectionFile = `${workspace.rootPath}/.artis/connection.json`;
    // The CLI supervisor owns idempotency and stores only its own PID/instance.
    const command = `${quote(this.options.executable ?? 'artis-workspace')} serve --root ${quote(workspace.rootPath)} --workspace ${quote(workspace.workspaceId)} --host 0.0.0.0 --port ${port} --connection-file ${quote(connectionFile)}${this.options.allowedOrigins?.length ? ` --allowed-origin ${quote(this.options.allowedOrigins.join(','))}` : ''}${this.options.allowedHosts?.length ? ` --allowed-host ${quote(this.options.allowedHosts.join(','))}` : ''}${this.options.transportEnvelope ? ' --transport-envelope' : ''}`;
    const result = await client.run(command, { workingDirectory: workspace.rootPath, timeout: 45000 });

    if (result.exitCode) {
      throw new WorkspaceError('REMOTE_RUNTIME_FAILED', result.output ?? '沙箱运行时启动失败。');
    }
    const saved = parseJSON<WorkspaceConnection>(await client.fs.readFile(connectionFile));
    const actualPort = Number(new URL(saved.baseUrl).port);

    if (!Number.isInteger(actualPort) || actualPort < 1 || actualPort > 65535) {
      throw new WorkspaceError('REMOTE_RUNTIME_FAILED', '沙箱运行时没有返回有效端口。');
    }
    const endpoint = await client.getEndpoint(actualPort);
    const baseUrl =
      this.options.endpointUrl?.(endpoint.endpoint) ??
      (/^https?:/.test(endpoint.endpoint) ? endpoint.endpoint : `https://${endpoint.endpoint}`);
    const connection = {
      baseUrl: baseUrl.replace(/\/$/, ''),
      token: saved.token,
      resourceToken: saved.resourceToken,
      ...(endpoint.headers ? { headers: endpoint.headers } : {}),
      ...(this.options.pollIntervalMs ? { pollIntervalMs: this.options.pollIntervalMs } : {}),
    };
    const state = await new WorkspaceClient(connection).state();

    if (state.workspaceId !== workspace.workspaceId) {
      throw new WorkspaceError('REMOTE_IDENTITY_MISMATCH', '端口映射到了另一个工作区。', 409);
    }

    const runtime = { workspace, connection, instanceId: state.instanceId };

    // The remote response is untrusted until its wire version has been checked.
    const received: unknown = state.protocolVersion;

    if (received !== WORKSPACE_PROTOCOL_VERSION) {
      const actual = typeof received === 'number' ? String(received) : '缺失或格式错误';

      await this.stopRuntime(runtime).catch(() => undefined);
      throw new WorkspaceError('WORKSPACE_VERSION_MISMATCH',
        `沙箱工作区协议版本不匹配（需要 ${WORKSPACE_PROTOCOL_VERSION}，实际 ${actual}）。请用当前 SDK 重新打包工作区工具并更新沙箱镜像或安装包。`, 409);
    }

    return runtime;
  }
  inspect(runtime: RuntimeHandle): Promise<RuntimeState> {
    return new WorkspaceClient(runtime.connection).state();
  }
  async stopRuntime(runtime: RuntimeHandle): Promise<void> {
    const client = this.clients.get(`${runtime.workspace.projectId}/${runtime.workspace.workspaceId}`);

    if (!client) {
      throw new WorkspaceError('REMOTE_DISCONNECTED', '远程工作区未连接。');
    }
    if ((await this.inspect(runtime)).instanceId !== runtime.instanceId) {
      throw new WorkspaceError('INSTANCE_CHANGED', '运行时已替换。', 409);
    }
    const result = await client.run(
      `${quote(this.options.executable ?? 'artis-workspace')} stop --root ${quote(runtime.workspace.rootPath)} --instance ${quote(runtime.instanceId)}`,
      { timeout: 10000 },
    );

    if (result.exitCode) {
      throw new WorkspaceError('REMOTE_STOP_FAILED', '远程运行时停止尚未确认。');
    }
  }
}
