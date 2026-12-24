import { Module } from '@nestjs/common';
import { SubmitSuggestionUseCase } from './application/submit-suggestion.use-case';
import { CLOCK, type Clock } from './domain/ports/clock.port';
import { HttpPostHogErrorReporterAdapter } from './infrastructure/error-reporting/http-posthog-error-reporter.adapter';
import { SuggestionController } from './infrastructure/http/suggestion.controller';
import { HttpLinearIssueAdapter } from './infrastructure/linear/http-linear-issue.adapter';
import { SupabaseSuggestionRepository } from './infrastructure/persistence/supabase-suggestion.repository';

@Module({
  controllers: [SuggestionController],
  providers: [
    SubmitSuggestionUseCase,
    SupabaseSuggestionRepository,
    HttpLinearIssueAdapter,
    HttpPostHogErrorReporterAdapter,
    { provide: CLOCK, useValue: (() => new Date()) satisfies Clock },
  ],
})
export class SuggestionModule {}
