import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { LinearIssueInput } from '../../domain/suggestion.entity';

const LINEAR_GRAPHQL_URL = 'https://api.linear.app/graphql';
const LINEAR_TIMEOUT_MS = 5000;

const ISSUE_CREATE_MUTATION = `mutation IssueCreate($input: IssueCreateInput!) {
  issueCreate(input: $input) { success issue { identifier } }
}`;

const issueCreateResponseSchema = z.object({
  // Linear can answer 200 with GraphQL errors next to partial data.
  errors: z.never().optional(),
  data: z.object({
    issueCreate: z.object({
      success: z.literal(true),
      issue: z.object({ identifier: z.string().min(1) }),
    }),
  }),
});

/**
 * Docs: https://linear.app/developers/graphql
 * Without `LINEAR_API_KEY` (local, CI, staging) the adapter is disabled and
 * makes no HTTP call.
 */
@Injectable()
export class HttpLinearIssueAdapter {
  readonly #apiKey: string | undefined;

  constructor(configService: ConfigService) {
    this.#apiKey = configService.get<string>('LINEAR_API_KEY') || undefined;
  }

  /** Returns the issue identifier (`PUL-123`), or `null` when Linear is not configured. */
  async createIssue(input: LinearIssueInput): Promise<string | null> {
    if (!this.#apiKey) return null;

    const response = await fetch(LINEAR_GRAPHQL_URL, {
      method: 'POST',
      // A personal API key goes in raw: Linear rejects it behind `Bearer`.
      headers: {
        Authorization: this.#apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: ISSUE_CREATE_MUTATION,
        variables: { input },
      }),
      signal: AbortSignal.timeout(LINEAR_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Linear issueCreate responded ${response.status}`);
    }

    const body: unknown = await response.json();
    const parsed = issueCreateResponseSchema.safeParse(body);
    if (!parsed.success) {
      // The raw payload stays in `cause`, for logs only.
      throw new Error('Linear issueCreate did not create the issue', {
        cause: body,
      });
    }
    return parsed.data.data.issueCreate.issue.identifier;
  }
}
