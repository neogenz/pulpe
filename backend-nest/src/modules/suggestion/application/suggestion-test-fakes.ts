import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type {
  ErrorReportContext,
  ErrorReporterPort,
} from '../domain/ports/error-reporter.port';
import type {
  LinearIssueInput,
  LinearIssuePort,
} from '../domain/ports/linear-issue.port';
import type {
  NewSuggestion,
  SuggestionRepositoryPort,
} from '../domain/ports/suggestion-repository.port';

export interface StoredSuggestion extends NewSuggestion {
  createdAt: Date;
  linearIssueId: string | null;
}

export class InMemorySuggestionRepository implements SuggestionRepositoryPort {
  readonly rows: StoredSuggestion[] = [];

  constructor(private readonly now: () => Date) {}

  async insert(suggestion: NewSuggestion): Promise<void> {
    this.rows.push({
      ...suggestion,
      createdAt: this.now(),
      linearIssueId: null,
    });
  }

  async countSince(userId: string, since: Date): Promise<number> {
    return this.rows.filter(
      (row) => row.userId === userId && row.createdAt >= since,
    ).length;
  }

  async setLinearIssueId(id: string, linearIssueId: string): Promise<void> {
    const row = this.rows.find((candidate) => candidate.id === id);
    if (row) row.linearIssueId = linearIssueId;
  }
}

export class FakeLinearIssue implements LinearIssuePort {
  readonly inputs: LinearIssueInput[] = [];

  constructor(
    private readonly answer: () => Promise<string | null> = async () =>
      'PUL-500',
  ) {}

  async createIssue(input: LinearIssueInput): Promise<string | null> {
    this.inputs.push(input);
    return this.answer();
  }
}

export class FakeErrorReporter implements ErrorReporterPort {
  readonly captured: { error: unknown; context: ErrorReportContext }[] = [];

  async captureException(
    error: unknown,
    context: ErrorReportContext,
  ): Promise<void> {
    this.captured.push({ error, context });
  }
}

export const testUser = (email = 'lea@example.com'): AuthenticatedUser => ({
  id: '7c0e5a52-1b7d-4d0b-9a55-5a2d0d6f9c01',
  email,
  accessToken: 'token',
  clientKey: Buffer.alloc(32),
});
