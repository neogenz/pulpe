import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { type TagCreate } from 'pulpe-shared';
import { SupabaseTagRepository } from '../infrastructure/persistence/supabase-tag.repository';
import type { Tag } from '../domain/tag.entity';

@Injectable()
export class CreateTagUseCase {
  constructor(
    private readonly repo: SupabaseTagRepository,
    @InjectPinoLogger(CreateTagUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(dto: TagCreate, user: AuthenticatedUser): Promise<Tag> {
    const entity = await this.repo.insert({ name: dto.name });

    this.logger.info(
      { tagId: entity.id, userId: user.id, operation: 'tag.create' },
      'Tag created',
    );

    return entity;
  }
}
