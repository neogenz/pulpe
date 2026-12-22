export const LINEAR_ISSUE_DELETION_PORT = Symbol('LINEAR_ISSUE_DELETION_PORT');

export interface LinearIssueReference {
  /** Issue number (`PUL-123`), or the message id used as the issue id at creation. */
  id: string;
  /** False when no number was saved: the issue may never have been created. */
  isConfirmed: boolean;
}

export type LinearIssueDeletionResult =
  | { ok: true }
  | { ok: false; reason: 'disabled' }
  | { ok: false; reason: 'failed'; failedIssueIds: string[] };

export interface LinearIssueDeletionPort {
  /**
   * Never throws: the account is already gone when this runs.
   * An unconfirmed issue that Linear does not know is not a failure.
   */
  deleteIssues(
    issues: LinearIssueReference[],
  ): Promise<LinearIssueDeletionResult>;
}
