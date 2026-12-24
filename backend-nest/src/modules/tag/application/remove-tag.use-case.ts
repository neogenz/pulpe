import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseTagRepository } from '../infrastructure/persistence/supabase-tag.repository';

@Injectable()
export class RemoveTagUseCase {
  constructor(
    private readonly repo: SupabaseTagRepository,
    @InjectPinoLogger(RemoveTagUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<void> {
    await this.repo.delete(id);
    this.logger.info(
      { tagId: id, userId: user.id, operation: 'tag.remove' },
      'Tag deleted',
    );
  }
}
