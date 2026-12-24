import type { McpAccessMode } from 'pulpe-shared';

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

/** An active grant between one user and one OAuth client. Key `(userId, clientId)`. */
export interface ActiveMcpConnection {
  readonly id: string;
  readonly clientId: string;
  readonly mode: McpAccessMode;
  /** 32-byte vault key, already unwrapped. Zeroed by the caller after the request. */
  readonly clientKey: Buffer;
}

/** What the Connections screen shows: never the key. */
export interface McpConnectionSummary {
  readonly id: string;
  readonly clientName: string;
  readonly mode: McpAccessMode;
  readonly authorizedAt: string;
}
