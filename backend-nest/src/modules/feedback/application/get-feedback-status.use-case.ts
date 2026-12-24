import { Injectable } from '@nestjs/common';
import type { FeedbackStatusResponse } from 'pulpe-shared';
import { SupabaseFeedbackRepository } from '../infrastructure/persistence/supabase-feedback.repository';

@Injectable()
export class GetFeedbackStatusUseCase {
  constructor(private readonly repository: SupabaseFeedbackRepository) {}

  async execute(): Promise<FeedbackStatusResponse> {
    return { hasSubmitted: await this.repository.hasSubmitted() };
  }
}
