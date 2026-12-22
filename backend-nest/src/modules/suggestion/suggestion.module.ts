import { Module } from '@nestjs/common';
import { createInfoLoggerProvider } from '@common/logger';
import { SupabaseModule } from '@modules/supabase/supabase.module';
import { SubmitSuggestionUseCase } from './application/submit-suggestion.use-case';
import { CLOCK, type Clock } from './domain/ports/clock.port';
import { ERROR_REPORTER } from './domain/ports/error-reporter.port';
import { LINEAR_ISSUE_PORT } from './domain/ports/linear-issue.port';
import { SUGGESTION_REPOSITORY } from './domain/ports/suggestion-repository.port';
import { HttpPostHogErrorReporterAdapter } from './infrastructure/error-reporting/http-posthog-error-reporter.adapter';
import { SuggestionController } from './infrastructure/http/suggestion.controller';
import { HttpLinearIssueAdapter } from './infrastructure/linear/http-linear-issue.adapter';
import { SupabaseSuggestionRepository } from './infrastructure/persistence/supabase-suggestion.repository';

@Module({
  imports: [SupabaseModule],
  controllers: [SuggestionController],
  providers: [
    SubmitSuggestionUseCase,
    { provide: SUGGESTION_REPOSITORY, useClass: SupabaseSuggestionRepository },
    { provide: LINEAR_ISSUE_PORT, useClass: HttpLinearIssueAdapter },
    { provide: ERROR_REPORTER, useClass: HttpPostHogErrorReporterAdapter },
    { provide: CLOCK, useValue: (() => new Date()) satisfies Clock },
    createInfoLoggerProvider(HttpPostHogErrorReporterAdapter.name),
    createInfoLoggerProvider(SubmitSuggestionUseCase.name),
  ],
})
export class SuggestionModule {}
