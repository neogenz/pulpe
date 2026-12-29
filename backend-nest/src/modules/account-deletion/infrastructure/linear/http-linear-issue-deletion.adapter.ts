import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type {
  LinearIssueDeletionResult,
  LinearIssueReference,
} from '../../domain/account-deletion.entity';

const LINEAR_GRAPHQL_URL = 'https://api.linear.app/graphql';
const LINEAR_TIMEOUT_MS = 5000;

// No `permanentlyDelete`: it needs an Admin key. Linear empties its trash after
// 30 days, the delay the privacy policy states for these tickets.
const ISSUE_DELETE_MUTATION = `mutation IssueDelete($id: String!) {
  issueDelete(id: $id) { success }
}`;

interface IssueDeleteResponse {
  errors?: { message?: string }[];
  data?: { issueDelete?: { success?: boolean } };
}

// Linear has no dedicated error code for it: `INPUT_ERROR` covers any bad input.
const isUnknownIssue = (body: IssueDeleteResponse | null): boolean =>
  body?.errors?.[0]?.message?.startsWith('Entity not found') ?? false;

/**
 * Deletes the Linear issues opened from a user's « Une idée ? Un souci ? »
 * messages, since they hold the user's email and message.
 * Docs: https://linear.app/developers/graphql
 * Without `LINEAR_API_KEY` the adapter is disabled and makes no HTTP call.
 */
@Injectable()
export class HttpLinearIssueDeletionAdapter {
  readonly #apiKey: string | undefined;

  constructor(
    @InjectPinoLogger(HttpLinearIssueDeletionAdapter.name)
    private readonly logger: InfoLogger,
    configService: ConfigService,
  ) {
    this.#apiKey = configService.get<string>('LINEAR_API_KEY') || undefined;
  }

  /**
   * Never throws: the account is already gone when this runs.
   * An unconfirmed issue that Linear does not know is not a failure.
   */
  async deleteIssues(
    issues: LinearIssueReference[],
  ): Promise<LinearIssueDeletionResult> {
    if (!this.#apiKey) return { ok: false, reason: 'disabled' };

    const failedIssueIds: string[] = [];
    for (const issue of issues) {
      if (!(await this.#deleteIssue(issue, this.#apiKey))) {
        failedIssueIds.push(issue.id);
      }
    }
    return failedIssueIds.length === 0
      ? { ok: true }
      : { ok: false, reason: 'failed', failedIssueIds };
  }

  async #deleteIssue(
    { id: issueId, isConfirmed }: LinearIssueReference,
    apiKey: string,
  ): Promise<boolean> {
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
      const body = (await response
        .json()
        .catch(() => null)) as IssueDeleteResponse | null;
      if (response.ok && !body?.errors && body?.data?.issueDelete?.success) {
        return true;
      }
      if (!isConfirmed && isUnknownIssue(body)) return true;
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
