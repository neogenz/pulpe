import type { McpAccessMode } from 'pulpe-shared';

/** What the Connections screen shows: never the key. */
export type { McpConnection } from 'pulpe-shared';

/** A grant written by the consent page: what an agent client may do with one user's vault. */
export interface NewMcpConnection {
  readonly userId: string;
  readonly clientId: string;
  /** As declared by the client at registration, never typed by the user. */
  readonly clientName: string;
  readonly mode: McpAccessMode;
  /** The user's vault key, wrapped with `MCP_WRAPPING_KEY` (base64). */
  readonly wrappedClientKey: string;
}

/** The live grant behind one `/mcp` request. */
export interface ActiveMcpConnection {
  readonly id: string;
  readonly mode: McpAccessMode;
}
