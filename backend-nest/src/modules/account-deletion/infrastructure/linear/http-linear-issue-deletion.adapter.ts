import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import type {
  LinearIssueDeletionPort,
  LinearIssueDeletionResult,
} from '../../domain/ports/linear-issue-deletion.port';

const LINEAR_GRAPHQL_URL = 'https://api.linear.app/graphql';
const LINEAR_TIMEOUT_MS = 5000;

// `permanentlyDelete` skips Linear's 30-day trash, which would outlast the
// 3-day erasure promised in the privacy policy.
const ISSUE_DELETE_MUTATION = `mutation IssueDelete($id: String!) {
  issueDelete(id: $id, permanentlyDelete: true) { success }
}`;

/**
 * Deletes the Linear issues opened from a user's « Une idée ? Un souci ? »
 * messages, since they hold the user's email and message.
 * Docs: https://linear.app/developers/graphql
 * Without `LINEAR_API_KEY` the adapter is disabled and makes no HTTP call.
 */
@Injectable()
export class HttpLinearIssueDeletionAdapter implements LinearIssueDeletionPort {
  readonly #apiKey: string | undefined;

  constructor(
    @InjectInfoLogger(HttpLinearIssueDeletionAdapter.name)
    private readonly logger: InfoLogger,
    configService: ConfigService,
  ) {
    this.#apiKey = configService.get<string>('LINEAR_API_KEY') || undefined;
  }

  async deleteIssues(issueIds: string[]): Promise<LinearIssueDeletionResult> {
    if (!this.#apiKey) return { ok: false, reason: 'disabled' };

    const failedIssueIds: string[] = [];
    for (const issueId of issueIds) {
      if (!(await this.#deleteIssue(issueId, this.#apiKey))) {
        failedIssueIds.push(issueId);
      }
    }
    return failedIssueIds.length === 0
      ? { ok: true }
      : { ok: false, reason: 'failed', failedIssueIds };
  }

  async #deleteIssue(issueId: string, apiKey: string): Promise<boolean> {
    try {
      const response = await fetch(LINEAR_GRAPHQL_URL, {
        method: 'POST',
        // A personal API key goes in raw: Linear rejects it behind `Bearer`.
        headers: { Authorization: apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: ISSUE_DELETE_MUTATION,
          variables: { id: issueId },
        }),
        signal: AbortSignal.timeout(LINEAR_TIMEOUT_MS),
      });
      const body = (await response.json().catch(() => null)) as {
        errors?: unknown;
        data?: { issueDelete?: { success?: boolean } };
      } | null;
      if (response.ok && !body?.errors && body?.data?.issueDelete?.success) {
        return true;
      }
      this.logger.warn(
        { issueId, statusCode: response.status, errors: body?.errors },
        'Linear issueDelete did not delete the issue',
      );
      return false;
    } catch (error) {
      this.logger.warn({ issueId, err: error }, 'Linear issueDelete failed');
      return false;
    }
  }
}
