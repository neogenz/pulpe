import type { McpActivity } from 'pulpe-shared';

export type { McpActivity };

/** One write gesture made by an agent: the tool, not its content. */
export interface NewMcpActivity extends Pick<McpActivity, 'tool' | 'outcome'> {
  readonly connectionId: string;
  readonly userId: string;
}
