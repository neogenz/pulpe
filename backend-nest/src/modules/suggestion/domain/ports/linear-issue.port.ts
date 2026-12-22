export const LINEAR_ISSUE_PORT = Symbol('LINEAR_ISSUE_PORT');

export interface LinearIssueInput {
  id: string;
  teamId: string;
  stateId: string;
  labelIds: string[];
  title: string;
  description: string;
}

export interface LinearIssuePort {
  /** Returns the issue identifier (`PUL-123`), or `null` when Linear is not configured. */
  createIssue(input: LinearIssueInput): Promise<string | null>;
}
