import type { McpAccessMode } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';

/** MCP `ToolAnnotations`, declared per tool, never inferred. */
export interface McpToolAnnotations {
  readonly readOnlyHint: boolean;
  readonly destructiveHint: boolean;
  readonly idempotentHint: boolean;
  /** Always false: every tool acts on the user's Pulpe data only. */
  readonly openWorldHint: false;
}

export interface McpToolResult {
  /** Plain text rendered to the model. Never the raw entity. */
  readonly text: string;
  /** Present only on a reply that changed nothing (a question back to the user, or a write that applied nothing): the activity log skips it. */
  readonly wrote?: false;
}

export interface McpTool<Args = Record<string, unknown>> {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  /** Minimal connection mode required to list and call this tool. */
  readonly mode: McpAccessMode;
  readonly annotations: McpToolAnnotations;
  /** Zod raw shape, typed loosely so the domain stays free of zod. */
  readonly inputSchema: Record<string, unknown>;
  execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult>;
}
