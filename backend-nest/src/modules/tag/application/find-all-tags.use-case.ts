import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseTagRepository } from '../infrastructure/persistence/supabase-tag.repository';
import type { Tag } from '../domain/tag.entity';

@Injectable()
export class FindAllTagsUseCase {
  constructor(
    private readonly repo: SupabaseTagRepository,
    @InjectPinoLogger(FindAllTagsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(user: AuthenticatedUser): Promise<Tag[]> {
    const entities = await this.repo.findAll();

    this.logger.info(
      { userId: user.id, count: entities.length, operation: 'tag.findAll' },
      'Tags fetched',
    );

    return entities;
  }
}
