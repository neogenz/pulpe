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

  /**
   * `DELETE /tags/:id` is idempotent: an unknown id succeeds. An MCP tool,
   * which must not report a deletion that never happened, passes `mustExist`.
   */
  async execute(
    id: string,
    user: AuthenticatedUser,
    options: { mustExist?: boolean } = {},
  ): Promise<void> {
    // Throws TAG_NOT_FOUND.
    if (options.mustExist) await this.repo.findById(id);
    await this.repo.delete(id);
    this.logger.info(
      { tagId: id, userId: user.id, operation: 'tag.remove' },
      'Tag deleted',
    );
  }
}
