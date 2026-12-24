import { Module } from '@nestjs/common';
import { SupabaseModule } from '@modules/supabase/supabase.module';
import { EncryptionModule } from '@modules/encryption/encryption.module';
import { CurrencyModule } from '@modules/currency/currency.module';
import { BudgetModule } from '@modules/budget/budget.module';
import { AssetController } from './infrastructure/http/asset.controller';
import { AssetCategoryController } from './infrastructure/http/asset-category.controller';
import { SupabaseAssetRepository } from './infrastructure/persistence/supabase-asset.repository';
import { AssetMapper } from './infrastructure/mappers/asset.mapper';
import { ASSET_REPOSITORY } from './domain/ports/asset-repository.port';
import { GetNetWorthUseCase } from './application/get-net-worth.use-case';
import { GetAssetHistoryUseCase } from './application/get-asset-history.use-case';
import { GetAssetBudgetImpactUseCase } from './application/get-asset-budget-impact.use-case';
import { CreateAssetUseCase } from './application/create-asset.use-case';
import { UpdateAssetUseCase } from './application/update-asset.use-case';
import { RemoveAssetUseCase } from './application/remove-asset.use-case';
import { RecordAssetSnapshotsUseCase } from './application/record-asset-snapshots.use-case';
import { DismissAssetSuggestionUseCase } from './application/dismiss-asset-suggestion.use-case';
import { CreateAssetTransferUseCase } from './application/create-asset-transfer.use-case';
import { UpdateAssetTransferUseCase } from './application/update-asset-transfer.use-case';
import { RemoveAssetTransferUseCase } from './application/remove-asset-transfer.use-case';
import { CreateAssetCategoryUseCase } from './application/create-asset-category.use-case';
import { UpdateAssetCategoryUseCase } from './application/update-asset-category.use-case';
import { RemoveAssetCategoryUseCase } from './application/remove-asset-category.use-case';

@Module({
  imports: [SupabaseModule, EncryptionModule, CurrencyModule, BudgetModule],
  controllers: [AssetController, AssetCategoryController],
  providers: [
    GetNetWorthUseCase,
    GetAssetHistoryUseCase,
    GetAssetBudgetImpactUseCase,
    CreateAssetUseCase,
    UpdateAssetUseCase,
    RemoveAssetUseCase,
    RecordAssetSnapshotsUseCase,
    DismissAssetSuggestionUseCase,
    CreateAssetTransferUseCase,
    UpdateAssetTransferUseCase,
    RemoveAssetTransferUseCase,
    CreateAssetCategoryUseCase,
    UpdateAssetCategoryUseCase,
    RemoveAssetCategoryUseCase,
    { provide: ASSET_REPOSITORY, useClass: SupabaseAssetRepository },
    AssetMapper,
  ],
})
export class AssetModule {}
