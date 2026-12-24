import { Injectable } from '@nestjs/common';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { SupabaseTagRepository } from '../infrastructure/persistence/supabase-tag.repository';
import type { Tag } from '../domain/tag.entity';
import { CreateTagUseCase } from './create-tag.use-case';
import { RemoveTagUseCase } from './remove-tag.use-case';
import { UpdateTagUseCase } from './update-tag.use-case';

/**
 * Tag writes, for in-process consumers that have no HTTP request. `rename` and
 * `remove` reject with `TAG_NOT_FOUND` on an unknown id; `create` and `rename`
 * reject with `TAG_ALREADY_EXISTS` when the name is taken, case ignored.
 */
@Injectable()
export class WriteTagsInProcessUseCase {
  constructor(
    private readonly createTag: CreateTagUseCase,
    private readonly updateTag: UpdateTagUseCase,
    private readonly repo: SupabaseTagRepository,
    private readonly removeTag: RemoveTagUseCase,
    private readonly session: AuthenticatedSupabaseProvider,
  ) {}

  create(name: string): Promise<Tag> {
    return this.createTag.execute({ name }, this.session.user);
  }

  rename(id: string, name: string): Promise<Tag> {
    return this.updateTag.execute(id, { name }, this.session.user);
  }

  async remove(id: string): Promise<void> {
    // The repository delete succeeds silently on an unknown id, and the REST
    // route keeps that behavior; an agent must not report a success for nothing.
    await this.repo.findById(id);
    await this.removeTag.execute(id, this.session.user);
  }
}
