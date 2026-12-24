import { Module } from '@nestjs/common';
import { GetFeedbackStatusUseCase } from './application/get-feedback-status.use-case';
import { SubmitFeedbackUseCase } from './application/submit-feedback.use-case';
import { FeedbackController } from './infrastructure/http/feedback.controller';
import { SupabaseFeedbackRepository } from './infrastructure/persistence/supabase-feedback.repository';

@Module({
  controllers: [FeedbackController],
  providers: [
    SubmitFeedbackUseCase,
    GetFeedbackStatusUseCase,
    SupabaseFeedbackRepository,
  ],
})
export class FeedbackModule {}
