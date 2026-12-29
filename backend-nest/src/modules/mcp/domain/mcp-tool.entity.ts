import type { AuthenticatedUser } from '@common/decorators/user.decorator';

export interface McpToolResult {
  /** Plain text rendered to the model. Never the raw entity. */
  readonly text: string;
  /** Present only on a reply that changed nothing (a question back to the user, or a write that applied nothing): the activity log skips it. */
  readonly wrote?: false;
}

interface McpToolDefinition<Args> {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  /** Zod raw shape, typed loosely so the domain stays free of zod. */
  readonly inputSchema: Record<string, unknown>;
  execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult>;
}

/** `mode` is the minimal connection mode required to list and call a tool. */
export interface McpReadTool<
  Args = Record<string, unknown>,
> extends McpToolDefinition<Args> {
  readonly mode: 'read';
}

/** Both flags are required: a forgotten one would announce a deletion as harmless. */
export interface McpWriteTool<
  Args = Record<string, unknown>,
> extends McpToolDefinition<Args> {
  readonly mode: 'read_write';
  /** It can change or remove something the user already has. */
  readonly destructive: boolean;
  /** The same call made twice leaves the same data as one. */
  readonly idempotent: boolean;
}

export type McpTool = McpReadTool | McpWriteTool;

/** The hints a client shows before a call. Every tool acts on the user's Pulpe data only. */
export const annotationsOf = (tool: McpTool) => ({
  readOnlyHint: tool.mode === 'read',
  destructiveHint: tool.mode === 'read_write' && tool.destructive,
  idempotentHint: tool.mode === 'read' || tool.idempotent,
  openWorldHint: false,
});
