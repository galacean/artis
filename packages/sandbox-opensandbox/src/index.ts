import { hostMCPURL } from '@galacean/artis-app-protocol';
import { Sandbox, SandboxManager, ConnectionConfig } from '@alibaba-group/opensandbox';
import type { ConnectionConfigOptions, Execution } from '@alibaba-group/opensandbox';
import { RemoteWorkspaceProvider } from '@galacean/artis-workspace/node';
import type { RemoteWorkspaceClient } from '@galacean/artis-workspace/node';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { AgentRuntimeAdapter, AgentRuntimeHandle } from '@galacean/artis-app-server';
import { WorkspaceError } from '@galacean/artis-workspace';
import {
  prepareRuntimeTurnContext,
  previousMessages,
  applyRuntimeCanvasContext,
  nativeSession,
} from '@galacean/artis-app-server/runtime';
import type { DeliveredContext, AgentSessionPersistence } from '@galacean/artis-app-server/runtime';
import { gatewayHeaders } from './gateway-auth.js';

const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
const quote = (text: string): string => `'${text.replace(/'/g, "'\\''")}'`;

function hostMCPArgs(environment: NodeJS.ProcessEnv): string[] {
  const daemonURL = environment.ARTIS_DAEMON_URL;
  const token = environment.ARTIS_TOOL_TOKEN;

  if (!daemonURL || !token) {
    return [];
  }
  const url = hostMCPURL(daemonURL);

  return [
    '-c', `mcp_servers.artis.url=${JSON.stringify(url)}`,
    '-c', 'mcp_servers.artis.bearer_token_env_var="ARTIS_TOOL_TOKEN"',
  ];
}

export type OpenSandboxOptions = {
  connection: ConnectionConfigOptions;
  image: string;
  timeoutSeconds?: number;
  credentials?: { authFile: string; configFile?: string };
  sandboxEnv?: Record<string, string>;
  load(projectId: string, workspaceId: string): string | undefined;
  save(projectId: string, workspaceId: string, sandboxId: string): void;
  sessionStore?: AgentSessionPersistence;
};
export class OpenSandboxHost {
  private clients = new Map<string, Promise<Sandbox>>();
  private config: ConnectionConfig;
  constructor(private readonly options: OpenSandboxOptions) {
    this.config = new ConnectionConfig(options.connection);
  }
  async available(): Promise<boolean> {
    try {
      const manager = SandboxManager.create({ connectionConfig: this.config });

      await manager.listSandboxInfos({});

      return true;
    } catch {
      return false;
    }
  }
  async sandbox(projectId: string, workspaceId: string, allowCreate = true): Promise<Sandbox> {
    const key = `${projectId}/${workspaceId}`;
    let pending = this.clients.get(key);

    if (pending) {
      try {
        const current = await pending;

        await current.getInfo();

        return current;
      } catch (error) {
        if ((error as { statusCode?: number }).statusCode !== 404) { throw error; }
        if (this.clients.get(key) === pending) { this.clients.delete(key); }
        pending = undefined;
      }
    }
    if (!pending) {
      if (!allowCreate) { throw new WorkspaceError('SANDBOX_REPLACED', '沙箱已失效，本次任务结束。请发起新任务恢复已保存作品后继续。', 409); }
      pending = this.connect(projectId, workspaceId);
      this.clients.set(key, pending);
    }
    try {
      return await pending;
    } catch (error) {
      this.clients.delete(key);
      throw error;
    }
  }
  private async connect(projectId: string, workspaceId: string): Promise<Sandbox> {
    const id = this.options.load(projectId, workspaceId);
    let sandbox: Sandbox | undefined;

    if (id) {
      try {
        sandbox = await Sandbox.connect({ sandboxId: id, connectionConfig: this.config });
      } catch (error) {
        if ((error as { statusCode?: number }).statusCode !== 404) {
          throw error;
        }
      }
    }
    sandbox ??= await Sandbox.create({
      connectionConfig: this.config,
      image: this.options.image,
      timeoutSeconds: this.options.timeoutSeconds ?? 28800,
      readyTimeoutSeconds: 90,
      metadata: { application: 'artis', projectId, workspaceId },
      env: this.options.sandboxEnv,
      resource: { cpu: '1', memory: '1Gi' },
    });
    this.options.save(projectId, workspaceId, sandbox.id);
    if (this.options.credentials) {
      await sandbox.files.createDirectories([{ path: '/root/.codex', mode: 700 }]);
      await sandbox.files.writeFiles([
        { path: '/root/.codex/auth.json', data: await readFile(this.options.credentials.authFile, 'utf8'), mode: 600 },
        ...(this.options.credentials.configFile
          ? [{ path: '/root/.codex/config.toml', data: await readFile(this.options.credentials.configFile, 'utf8'), mode: 600 }]
          : []),
      ]);
    }

    return sandbox;
  }
  readonly provider = new RemoteWorkspaceProvider({
    provider: 'opensandbox',
    connect: async identity => {
      const sandbox = await this.sandbox(identity.projectId, identity.workspaceId);
      const client: RemoteWorkspaceClient = {
        sandboxId: sandbox.id,
        fs: {
          readFile: path => sandbox.files.readFile(path),
          writeFile: async (path, content) => {
            await sandbox.files.writeFiles([{ path, data: content }]);
          },
        },
        run: async (command, options) => {
          const result = await sandbox.commands.run(command, {
            workingDirectory: options?.workingDirectory,
            timeoutSeconds: options?.timeout ? options.timeout / 1000 : undefined,
          });

          return {
            output: result.logs.stdout.map(item => item.text).join(''),
            exitCode: result.exitCode ?? result.error?.exitCode ?? undefined,
          };
        },
        getEndpoint: async port => {
          const endpoint = await sandbox.getEndpoint(port);
          const url = await sandbox.getEndpointUrl(port);

          return { port, endpoint: url, headers: gatewayHeaders(this.config, url, sandbox.id, port, endpoint.headers) };
        },
      };

      return client;
    },
    bootstrap: async (client, root) => {
      const result = await client.run(`artis-workspace init --root ${quote(root)}`, { timeout: 30000 });

      if (result.exitCode) {
        throw new Error(result.output ?? 'Workspace initialization failed.');
      }

      const metadata: unknown = JSON.parse(result.output ?? '{}');

      return { created: record(metadata)?.created === true };
    },
    rootPath: identity => `/workspace/${identity.projectId}/${identity.workspaceId}`,
  });
  runtime(): AgentRuntimeAdapter {
    type Running = {
      sandbox: Sandbox;
      executionId?: string;
      controller: AbortController;
      cancelled: boolean;
      execution: Promise<void>;
    };
    const jobs = new WeakMap<AgentRuntimeHandle, Running>();

    return {
      descriptor: {
        id: 'opensandbox-codex',
        displayName: 'OpenSandbox Codex',
        kind: 'remote-agent',
        icon: 'https://registry.npmmirror.com/@lobehub/icons-static-svg/latest/files/icons/codex-color.svg',
        protocolVersion: 1,
        capabilities: ['file-workspace', 'streaming', 'canvas-host-tools', 'canvas-visual-input'],
      },
      preparation: { workspace: { provider: 'opensandbox', instructionFormat: 'AGENTS.md' } },
      detect: async () => ({ runtimeId: 'opensandbox-codex', available: await this.available() }),
      start: async (input, sink, context) => {
        const workspaceId = `workspace-${input.conversationId.replace(/^conversation-/, '')}`;
        // Workspace preparation owns recreation and rehydration. Never switch
        // execution to an empty replacement halfway through starting a Run.
        const sandbox = await this.sandbox(input.projectId, workspaceId, false);
        const job: Running = { sandbox, controller: new AbortController(), cancelled: false, execution: Promise.resolve() };
        let delivered = input.initialCanvasSnapshot;
        let deliveredContext: DeliveredContext | undefined;
        const handle: AgentRuntimeHandle = {
          async receiveCanvasContext(update) {
            delivered = applyRuntimeCanvasContext(input, delivered, update);
          },
          async receiveCommandResult(receipt) {
            // MCP returns the authoritative snapshot to the running CLI in the tool result.
            delivered = receipt.snapshot;
            if (deliveredContext) {
              // A receipt delivers canvas groups, not an asynchronous restore notice.
              const hashes = prepareRuntimeTurnContext(input, delivered).hashes;

              for (const key of Object.keys(hashes).filter(key => key.startsWith('canvas.'))) { deliveredContext[key] = hashes[key]; }
            }
          },
        };

        jobs.set(handle, job);
        const bootstrap = [
          context.workspaceInstruction,
          'You are running in an isolated container. Use the artis MCP tools for built-in Skills and domain operations. Do not modify the platform tools directory.',
        ].filter(Boolean).join('\n\n');
        const session = nativeSession({
          sessionStore: this.options.sessionStore, runtimeId: 'opensandbox-codex', input, context,
          providerIdentity: sandbox.id, bootstrap,
        });
        const flags = ['--json', '--skip-git-repo-check', '--dangerously-bypass-approvals-and-sandbox',
          ...hostMCPArgs(context.toolEnvironment ?? {})];

        if (input.runtimeModel?.model) {
          flags.push('--model', input.runtimeModel.model);
        }
        if (input.runtimeModel?.reasoning) {
          flags.push('-c', 'model_reasoning_effort=' + JSON.stringify(input.runtimeModel.reasoning));
        }
        const promptFile = `${context.projectCwd}/.artis/prompt-${randomUUID()}.txt`;

        let startedThread: string | undefined;
        let turnStarted = false;
        let buffer = '';
        const seen = new Set<string>();
        let tail = Promise.resolve();
        let failure: string | undefined;
        const consume = (line: string): void => {
          let parsed: unknown;

          try {
            parsed = JSON.parse(line);
          } catch {
            return;
          }
          const event = record(parsed);

          if (!event) {
            return;
          }
          if (event.type === 'thread.started' && typeof event.thread_id === 'string') {
            startedThread = event.thread_id;
          }
          if (event.type === 'turn.started' || event.item !== undefined) {
            turnStarted = true;
          }
          if (event.type === 'turn.failed' || event.type === 'error') {
            failure = String(record(event.error)?.message ?? event.message ?? 'Remote Agent failed.');
          }
          const item = record(event.item);

          if (item?.type === 'mcp_tool_call' && typeof item.id === 'string' && typeof item.tool === 'string') {
            const key = `mcp-${item.id}`;
            const name = item.tool;

            if (!seen.has(key)) {
              seen.add(key);
              tail = tail.then(() => sink.emit({ type: 'tool_use', toolUseId: key, name, input: { server: item.server ?? 'artis' } }));
            }
            if (event.type === 'item.completed' && !seen.has(`${key}-done`)) {
              seen.add(`${key}-done`);
              const result = record(item.result);
              const content = Array.isArray(result?.content) ? result.content : [];
              const contentTypes = content.map(value => record(value)?.type).filter((value): value is string => typeof value === 'string');
              const isError = item.status === 'failed' || result?.isError === true || Boolean(item.error);

              tail = tail.then(() => sink.emit({ type: 'tool_result', toolUseId: key, content: { tool: name, status: item.status ?? 'completed', contentTypes }, isError }));
            }
          }

          if (event.type === 'item.completed' && item?.type === 'agent_message' && typeof item.text === 'string') {
            const text = item.text;
            const id = typeof item.id === 'string' ? item.id : text;

            if (!seen.has(id)) {
              seen.add(id);
              tail = tail.then(() => sink.emit({ type: 'text_delta', delta: text }));
            }
          }
        };

        const execute = async (previous?: typeof session.previous) => {
          const args = previous ? ['exec', 'resume', ...flags, previous.nativeSessionId] : ['exec', ...flags];
          const turn = prepareRuntimeTurnContext(input, delivered, previous?.deliveredContext);

          deliveredContext = turn.hashes;
          const prompt = [
            previous ? '' : bootstrap,
            ...(previous ? [] : previousMessages(input).slice(-7).map(message => message.role + ': ' + message.content)),
            turn.text, input.hiddenInstruction, 'User request:\n' + input.message,
          ].filter(Boolean).join('\n\n');

          await sandbox.files.writeFiles([{ path: promptFile, data: prompt, mode: 600 }]);
          job.controller.signal.throwIfAborted();
          const command = `codex ${args.map(quote).join(' ')} - < ${quote(promptFile)}`;
          let stderr = '';
          const execution: Execution = await sandbox.commands.run(
            command,
            {
              workingDirectory: context.projectCwd,
              timeoutSeconds: 1200,
              envs: Object.fromEntries(
                Object.entries(context.toolEnvironment ?? {}).filter(
                  (entry): entry is [string, string] => typeof entry[1] === 'string',
                ),
              ),
            },
            {
              onInit: value => {
                job.executionId = value.id;
                if (job.cancelled) {
                  void sandbox.commands.interrupt(value.id).catch(() => {});
                }
              },
              skipAccumulation: true,
              onStderr: value => { stderr = (stderr + value.text).slice(-2048); },
              onStdout: value => {
                buffer += value.text;
                let end: number;

                while ((end = buffer.indexOf('\n')) >= 0) {
                  consume(buffer.slice(0, end));
                  buffer = buffer.slice(end + 1);
                }
                if (buffer.trim().startsWith('{') && buffer.trim().endsWith('}')) {
                  try {
                    JSON.parse(buffer);
                    consume(buffer);
                    buffer = '';
                  } catch {
                    /* Wait for the rest of an incomplete JSON event. */
                  }
                }
                if (buffer.length > 1024 * 1024) {
                  throw new Error('Agent output line exceeds limit.');
                }
              },
            },
            job.controller.signal,
          );

          job.executionId = undefined;
          if (buffer.trim()) {
            consume(buffer);
          }
          await tail;

          const missingThread = /no rollout found for thread|thread.*(?:not found|does not exist)|session not found/i
            .test([failure, execution.error?.value, stderr].join('\n'));

          return { execution, missingThread };
        };

        session.begin();
        job.execution = (async () => {
          try {
            const attempt = await execute(session.previous);
            let execution = attempt.execution;

            // Only a missing thread before the first turn permits a retry. Never replay an action.
            if (session.previous && !job.cancelled && startedThread === undefined && !turnStarted && attempt.missingThread && (execution.exitCode !== 0 || failure !== undefined)) {
              buffer = '';
              failure = undefined;
              execution = (await execute()).execution;
            }
            if (job.cancelled) {
              return;
            }
            if (execution.exitCode !== 0 || failure !== undefined) {
              throw new Error(failure ?? execution.error?.value ?? `Agent exited with ${execution.exitCode}`);
            }
            await context.finalizeWorkspace?.();
          } finally {
            await sandbox.files.deleteFiles([promptFile]).catch(() => {});
          }
          if (!job.cancelled) {
            session.complete(startedThread, deliveredContext!);
          }
        })();
        // RunService may call cancel() from sink.fail(). Join only the execution and its
        // cleanup, never the terminal notification that is waiting for cancel() itself.
        void job.execution.then(
          () => { if (!job.cancelled) { return sink.end('completed'); } },
          (error: unknown) => {
            if (!job.cancelled) { return sink.fail('REMOTE_AGENT_FAILED', error instanceof Error ? error.message : String(error), true); }
          },
        );

        return handle;
      },
      async cancel(handle) {
        const job = jobs.get(handle);

        if (!job) {
          return;
        }
        job.cancelled = true;
        try {
          if (job.executionId) {
            await job.sandbox.commands.interrupt(job.executionId);
          }
        } finally {
          job.controller.abort();
        }
        // Execution failures have their own notification above. Only interruption
        // failures should make the host quarantine the workspace.
        await job.execution.catch(() => {});
      },
    };
  }
}
