export const LINEAR_ISSUE_DELETION_PORT = Symbol('LINEAR_ISSUE_DELETION_PORT');

export type LinearIssueDeletionResult =
  | { ok: true }
  | { ok: false; reason: 'disabled' }
  | { ok: false; reason: 'failed'; failedIssueIds: string[] };

export interface LinearIssueDeletionPort {
  /** Never throws: the account is already gone when this runs. */
  deleteIssues(issueIds: string[]): Promise<LinearIssueDeletionResult>;
}
