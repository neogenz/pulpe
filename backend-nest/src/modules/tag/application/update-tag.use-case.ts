import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { type TagUpdate } from 'pulpe-shared';
import { SupabaseTagRepository } from '../infrastructure/persistence/supabase-tag.repository';
import type { Tag } from '../domain/tag.entity';

@Injectable()
export class UpdateTagUseCase {
  constructor(
    private readonly repo: SupabaseTagRepository,
    @InjectPinoLogger(UpdateTagUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: TagUpdate,
    user: AuthenticatedUser,
  ): Promise<Tag> {
    const entity = await this.repo.update(id, dto);

    this.logger.info(
      { tagId: id, userId: user.id, operation: 'tag.update' },
      'Tag updated',
    );

    return entity;
  }
}
