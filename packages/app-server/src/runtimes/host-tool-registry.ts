import type { ToolScope } from '../security/tool-token-store.js';

export type ToolSideEffectLevel = 'read' | 'confirmable' | 'paid_async';
export type HostToolDomain = string;

export type ToolAvailabilityContext = {
  runId: string;
  projectId: string;
  conversationId?: string;
  scopes: readonly ToolScope[];
  [key: string]: unknown;
};

export type ToolExecutionContext = ToolAvailabilityContext & {
  toolCallId?: string;
  toolToken?: string;
  daemonUrl?: string;
  signal?: AbortSignal;
};

/** A tool that provides feedback to the host when it fails to execute. */
export class HostToolError extends Error {
  constructor (readonly code: string, readonly status: number, message: string, readonly terminal = false) {
    super(message);
    this.name = 'HostToolError';
  }
}

/** When registering the host tool, provide the name, input constraints, and execution logic. */
export type HostToolDefinition<TInput = unknown, TOutput = unknown> = {
  name: string;
  domain: HostToolDomain;
  pluginId?: string;
  requiredScopes: readonly ToolScope[];
  sideEffectLevel: ToolSideEffectLevel;
  timeoutMs?: number;
  inputSchema: Record<string, unknown> | ((context: ToolAvailabilityContext) => Record<string, unknown>);
  description: string | ((context: ToolAvailabilityContext) => string);
  isError?(result: unknown): boolean;
  isAvailable(context: ToolAvailabilityContext): boolean;
  resolve?(context: ToolAvailabilityContext): { description: string; inputSchema: Record<string, unknown> } | undefined;
  execute(context: ToolExecutionContext, input: TInput): Promise<TOutput>;
};
export type ResolvedHostToolDefinition = Omit<HostToolDefinition, 'inputSchema' | 'description'> & { inputSchema: Record<string, unknown>; description: string };

/** Register and distribute host tools to connect task contexts with processing functions. */
export class HostToolRegistry {
  private readonly tools = new Map<string, HostToolDefinition>();

  register<TInput, TOutput>(definition: HostToolDefinition<TInput, TOutput>): () => void {
    if (this.tools.has(definition.name)) { throw new Error('Duplicate tool ' + definition.name); }
    this.tools.set(definition.name, definition);

    return () => { if (this.tools.get(definition.name) === definition) { this.tools.delete(definition.name); } };
  }

  list(context: ToolAvailabilityContext): ResolvedHostToolDefinition[] {
    return [...this.tools.values()].filter(tool => tool.requiredScopes.every(scope => context.scopes.includes(scope))).flatMap(tool => {
      if (tool.resolve) {
        const resolved = tool.resolve(context);

        return resolved ? [{ ...tool, inputSchema: resolved.inputSchema, description: resolved.description }] : [];
      }
      if (!tool.isAvailable(context)) {return [];}

      return [{ ...tool, inputSchema: typeof tool.inputSchema === 'function' ? tool.inputSchema(context) : tool.inputSchema, description: typeof tool.description === 'function' ? tool.description(context) : tool.description }];
    }).sort((left, right) => left.domain.localeCompare(right.domain) || left.name.localeCompare(right.name));
  }

  get(name: string): HostToolDefinition | undefined {
    return this.tools.get(name);
  }

  async execute<TOutput = unknown>(context: ToolExecutionContext, name: string, input: unknown): Promise<TOutput> {
    const tool = this.tools.get(name);

    if (!tool) {
      throw new HostToolError('HOST_TOOL_NOT_FOUND', 404, `Host tool '${name}' is not registered.`);
    }
    if (!tool.isAvailable(context)) {
      throw new HostToolError('HOST_TOOL_UNAVAILABLE', 409, `Host tool '${name}' is not available for this run.`);
    }
    if (!tool.requiredScopes.every(scope => context.scopes.includes(scope))) {
      throw new HostToolError('TOOL_TOKEN_INVALID', 403, `Host tool '${name}' is missing required authorization scopes.`);
    }

    return await tool.execute(context, input) as TOutput;
  }
}
