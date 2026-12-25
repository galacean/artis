import { describe, expect, it, vi } from 'vitest';
import type { AgentRunEventPayload } from '@galacean/artis-app-protocol';
import { runtimeInput } from './runtime-input.js';
import { OpenSandboxHost } from '../src/index.js';

describe('OpenSandbox runtime MCP connection', () => {
  it('injects per-run credentials through the environment and records MCP evidence without image bytes', async () => {
    const host = new OpenSandboxHost({ connection: { domain: 'sandbox.example.test' }, image: 'test', load: () => undefined, save: () => {} });
    const writeFiles = vi.fn(async () => {});
    const run = vi.fn(async (_command: string, _options: unknown, callbacks: { onStdout(value: { text: string }): void }) => {
      for (const event of [
        { type: 'item.started', item: { id: 'call-1', type: 'mcp_tool_call', server: 'artis', tool: 'canvas_render' } },
        { type: 'item.completed', item: { id: 'call-1', type: 'mcp_tool_call', server: 'artis', tool: 'canvas_render', status: 'completed', result: { content: [{ type: 'image', data: 'private-large-image-bytes' }] } } },
      ]) {
        callbacks.onStdout({ text: JSON.stringify(event) + '\n' });
      }

      return { exitCode: 0 };
    });

    vi.spyOn(host, 'sandbox').mockResolvedValue({ files: { writeFiles, deleteFiles: async () => {} }, commands: { run } } as never);
    const events: AgentRunEventPayload[] = [];
    const end = vi.fn(async () => {});
    const finalizeWorkspace = vi.fn(async () => {});

    await host.runtime().start(runtimeInput(), {
      emit: async event => { events.push(event); }, end, fail: async message => { throw new Error(message); },
    }, { projectCwd: '/workspace/project-1', builtInSkills: {} as never, finalizeWorkspace, toolEnvironment: {
      ARTIS_DAEMON_URL: 'https://host.example.test:4181/proxy/artis', ARTIS_TOOL_TOKEN: 'run-scoped-test-token',
    } });
    await vi.waitFor(() => expect(end).toHaveBeenCalledWith('completed'));
    const [command, options] = run.mock.calls[0];

    expect(command).toContain('https://host.example.test:4181/proxy/artis/v1/mcp');
    expect(command).toContain('bearer_token_env_var');
    expect(command).not.toContain('run-scoped-test-token');
    expect(options).toMatchObject({ envs: { ARTIS_TOOL_TOKEN: 'run-scoped-test-token' } });
    expect(JSON.stringify(writeFiles.mock.calls)).not.toContain('run-scoped-test-token');
    expect(events).toContainEqual(expect.objectContaining({ type: 'tool_result', content: { tool: 'canvas_render', status: 'completed', contentTypes: ['image'] }, isError: false }));
    expect(JSON.stringify(events)).not.toContain('private-large-image-bytes');
    expect(finalizeWorkspace).toHaveBeenCalledOnce();
  });
});
