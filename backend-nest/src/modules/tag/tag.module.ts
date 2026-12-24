import { Module } from '@nestjs/common';
import { TagController } from './infrastructure/http/tag.controller';
import { SupabaseTagRepository } from './infrastructure/persistence/supabase-tag.repository';
import { TagMapper } from './infrastructure/mappers/tag.mapper';
import { FindAllTagsUseCase } from './application/find-all-tags.use-case';
import { CreateTagUseCase } from './application/create-tag.use-case';
import { UpdateTagUseCase } from './application/update-tag.use-case';
import { RemoveTagUseCase } from './application/remove-tag.use-case';
import { GetTagHistoryUseCase } from './application/get-tag-history.use-case';

@Module({
  controllers: [TagController],
  providers: [
    FindAllTagsUseCase,
    CreateTagUseCase,
    UpdateTagUseCase,
    RemoveTagUseCase,
    GetTagHistoryUseCase,
    SupabaseTagRepository,
    TagMapper,
  ],
  exports: [
    FindAllTagsUseCase,
    CreateTagUseCase,
    UpdateTagUseCase,
    RemoveTagUseCase,
  ],
})
export class TagModule {}
