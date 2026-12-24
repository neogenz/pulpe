import { Module } from '@nestjs/common';
import { TagController } from './infrastructure/http/tag.controller';
import { SupabaseTagRepository } from './infrastructure/persistence/supabase-tag.repository';
import { TagMapper } from './infrastructure/mappers/tag.mapper';
import { FindAllTagsUseCase } from './application/find-all-tags.use-case';
import { CreateTagUseCase } from './application/create-tag.use-case';
import { UpdateTagUseCase } from './application/update-tag.use-case';
import { RemoveTagUseCase } from './application/remove-tag.use-case';
import { GetTagHistoryUseCase } from './application/get-tag-history.use-case';
import { ReadTagsInProcessUseCase } from './application/read-tags-in-process.use-case';
import { WriteTagsInProcessUseCase } from './application/write-tags-in-process.use-case';

@Module({
  controllers: [TagController],
  providers: [
    FindAllTagsUseCase,
    CreateTagUseCase,
    UpdateTagUseCase,
    RemoveTagUseCase,
    GetTagHistoryUseCase,
    ReadTagsInProcessUseCase,
    WriteTagsInProcessUseCase,
    SupabaseTagRepository,
    TagMapper,
  ],
  exports: [ReadTagsInProcessUseCase, WriteTagsInProcessUseCase],
})
export class TagModule {}
