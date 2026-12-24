import { Injectable } from '@nestjs/common';
import type { FeedbackCreate } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { SupabaseFeedbackRepository } from '../infrastructure/persistence/supabase-feedback.repository';

@Injectable()
export class SubmitFeedbackUseCase {
  constructor(
    private readonly repository: SupabaseFeedbackRepository,
    @InjectPinoLogger(SubmitFeedbackUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    feedback: FeedbackCreate,
    user: AuthenticatedUser,
  ): Promise<void> {
    await this.repository.insert(feedback);
    this.logger.info(
      { userId: user.id, operation: 'feedback.submit' },
      'Feedback submitted',
    );
  }
}
