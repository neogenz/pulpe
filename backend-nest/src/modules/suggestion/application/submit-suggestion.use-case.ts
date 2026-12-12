import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { SuggestionCreate } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import { CLOCK, type Clock } from '../domain/ports/clock.port';
import {
  ERROR_REPORTER,
  type ErrorReporterPort,
} from '../domain/ports/error-reporter.port';
import {
  LINEAR_ISSUE_PORT,
  type LinearIssuePort,
} from '../domain/ports/linear-issue.port';
import {
  SUGGESTION_REPOSITORY,
  type SuggestionRepositoryPort,
} from '../domain/ports/suggestion-repository.port';
import {
  SUGGESTION_DAILY_LIMIT,
  isDemoEmail,
  startOfZurichDay,
  suggestionIssueInput,
} from '../domain/suggestion-rules';

@Injectable()
export class SubmitSuggestionUseCase {
  constructor(
    @Inject(SUGGESTION_REPOSITORY)
    private readonly repository: SuggestionRepositoryPort,
    @Inject(LINEAR_ISSUE_PORT)
    private readonly linear: LinearIssuePort,
    @Inject(ERROR_REPORTER)
    private readonly errorReporter: ErrorReporterPort,
    @Inject(CLOCK)
    private readonly clock: Clock,
    @InjectInfoLogger(SubmitSuggestionUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    suggestion: SuggestionCreate,
    user: AuthenticatedUser,
  ): Promise<void> {
    const loggingContext = { userId: user.id, operation: 'suggestion.submit' };
    if (isDemoEmail(user.email)) {
      throw new BusinessException(
        ERROR_DEFINITIONS.SUGGESTION_DEMO_FORBIDDEN,
        undefined,
        loggingContext,
      );
    }

    // Counted in the table, not by the in-memory throttler, so a deploy does
    // not reset it. Two parallel requests can both pass at 4: harmless.
    const sentToday = await this.repository.countSince(
      user.id,
      startOfZurichDay(this.clock()),
    );
    if (sentToday >= SUGGESTION_DAILY_LIMIT) {
      throw new BusinessException(
        ERROR_DEFINITIONS.SUGGESTION_DAILY_LIMIT,
        undefined,
        loggingContext,
      );
    }

    // Generated here because an insert under RLS cannot read the row back.
    const id = randomUUID();
    await this.repository.insert({ ...suggestion, id, userId: user.id });
    await this.#openLinearIssue(suggestion, id, user.email);
    this.logger.info(
      { ...loggingContext, suggestionId: id },
      'Suggestion submitted',
    );
  }

  async #openLinearIssue(
    suggestion: SuggestionCreate,
    suggestionId: string,
    email: string,
  ): Promise<void> {
    try {
      const identifier = await this.linear.createIssue(
        suggestionIssueInput(suggestion, suggestionId, email),
      );
      if (identifier) {
        await this.repository.setLinearIssueId(suggestionId, identifier);
      }
    } catch (error) {
      // The message is already saved: no retry, the SQL query in the
      // migration header finds rows left without a ticket.
      const context = { operation: 'suggestion.linear_issue', suggestionId };
      this.logger.warn(
        { ...context, err: error },
        'Linear issue not created for suggestion',
      );
      await this.errorReporter.captureException(error, context);
    }
  }
}
