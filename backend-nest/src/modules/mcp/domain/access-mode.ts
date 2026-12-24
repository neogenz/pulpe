import { mcpAccessModeSchema, type McpAccessMode } from 'pulpe-shared';

/** Checks the mode stored on `mcp_connection`, which is never a JWT claim. */
export function isAccessMode(value: unknown): value is McpAccessMode {
  return mcpAccessModeSchema.safeParse(value).success;
}

/** A `read_write` connection may use every tool; a `read` one only read tools. */
export function allowsTool(
  mode: McpAccessMode,
  toolMode: McpAccessMode,
): boolean {
  return mode === 'read_write' || toolMode === 'read';
}
