import { Module } from '@nestjs/common';
import { SubmitFeedbackUseCase } from './application/submit-feedback.use-case';
import { FeedbackController } from './infrastructure/http/feedback.controller';
import { SupabaseFeedbackRepository } from './infrastructure/persistence/supabase-feedback.repository';

@Module({
  controllers: [FeedbackController],
  providers: [SubmitFeedbackUseCase, SupabaseFeedbackRepository],
})
export class FeedbackModule {}
