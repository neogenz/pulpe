import { Module } from '@nestjs/common';
import { createInfoLoggerProvider } from '@common/logger';
import { SupabaseModule } from '@modules/supabase/supabase.module';
import { EncryptionModule } from '@modules/encryption/encryption.module';
import { UserModule } from '@modules/user/user.module';
import { CurrencyModule } from '@modules/currency/currency.module';
import { BudgetModule } from '@modules/budget/budget.module';
import { AssetController } from './infrastructure/http/asset.controller';
import { AssetCategoryController } from './infrastructure/http/asset-category.controller';
import { SupabaseAssetRepository } from './infrastructure/persistence/supabase-asset.repository';
import { CurrencyExchangeRateAdapter } from './infrastructure/adapters/currency-exchange-rate.adapter';
import { AssetMapper } from './infrastructure/mappers/asset.mapper';
import { ASSET_REPOSITORY } from './domain/ports/asset-repository.port';
import { EXCHANGE_RATE_PORT } from './domain/ports/exchange-rate.port';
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
  // UserModule exports USER_REPOSITORY (base currency); CurrencyModule exports
  // the FX service, reached only through the exchange-rate adapter; BudgetModule
  // exports the recalculation and available-preview ports.
  imports: [
    SupabaseModule,
    EncryptionModule,
    UserModule,
    CurrencyModule,
    BudgetModule,
  ],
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
    { provide: EXCHANGE_RATE_PORT, useClass: CurrencyExchangeRateAdapter },
    AssetMapper,
    createInfoLoggerProvider(GetNetWorthUseCase.name),
    createInfoLoggerProvider(GetAssetHistoryUseCase.name),
    createInfoLoggerProvider(GetAssetBudgetImpactUseCase.name),
    createInfoLoggerProvider(CreateAssetUseCase.name),
    createInfoLoggerProvider(UpdateAssetUseCase.name),
    createInfoLoggerProvider(RemoveAssetUseCase.name),
    createInfoLoggerProvider(RecordAssetSnapshotsUseCase.name),
    createInfoLoggerProvider(CreateAssetTransferUseCase.name),
    createInfoLoggerProvider(UpdateAssetTransferUseCase.name),
    createInfoLoggerProvider(RemoveAssetTransferUseCase.name),
    createInfoLoggerProvider(CreateAssetCategoryUseCase.name),
    createInfoLoggerProvider(UpdateAssetCategoryUseCase.name),
    createInfoLoggerProvider(RemoveAssetCategoryUseCase.name),
    createInfoLoggerProvider(SupabaseAssetRepository.name),
  ],
})
export class AssetModule {}
