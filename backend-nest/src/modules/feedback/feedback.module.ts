import { Module } from '@nestjs/common';
import { GetFeedbackStatusUseCase } from './application/get-feedback-status.use-case';
import { SubmitFeedbackUseCase } from './application/submit-feedback.use-case';
import { FEEDBACK_REPOSITORY } from './domain/ports/feedback-repository.port';
import { FeedbackController } from './infrastructure/http/feedback.controller';
import { SupabaseFeedbackRepository } from './infrastructure/persistence/supabase-feedback.repository';

@Module({
  controllers: [FeedbackController],
  providers: [
    SubmitFeedbackUseCase,
    GetFeedbackStatusUseCase,
    {
      provide: FEEDBACK_REPOSITORY,
      useClass: SupabaseFeedbackRepository,
    },
  ],
})
export class FeedbackModule {}
