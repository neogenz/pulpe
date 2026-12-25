import { Module } from '@nestjs/common';
import { BudgetTemplateController } from './infrastructure/http/budget-template.controller';
import { BudgetModule } from '@modules/budget/budget.module';
import { CurrencyModule } from '@modules/currency/currency.module';
import { UserModule } from '@modules/user/user.module';
import { SupabaseBudgetTemplateRepository } from './infrastructure/persistence/supabase-budget-template.repository';
import { FindAllTemplatesUseCase } from './application/find-all-templates.use-case';
import { DuplicateTemplateUseCase } from './application/duplicate-template.use-case';
import { FindTemplateUseCase } from './application/find-template.use-case';
import { CreateTemplateUseCase } from './application/create-template.use-case';
import { CreateTemplateFromOnboardingUseCase } from './application/create-template-from-onboarding.use-case';
import { UpdateTemplateUseCase } from './application/update-template.use-case';
import { RemoveTemplateUseCase } from './application/remove-template.use-case';
import { CheckTemplateUsageUseCase } from './application/check-template-usage.use-case';
import { FindTemplateLinesUseCase } from './application/find-template-lines.use-case';
import { FindTemplateLineUseCase } from './application/find-template-line.use-case';
import { BulkTemplateLineOperationsUseCase } from './application/bulk-template-line-operations.use-case';

@Module({
  imports: [BudgetModule, CurrencyModule, UserModule],
  controllers: [BudgetTemplateController],
  providers: [
    SupabaseBudgetTemplateRepository,
    FindAllTemplatesUseCase,
    FindTemplateUseCase,
    CreateTemplateUseCase,
    CreateTemplateFromOnboardingUseCase,
    UpdateTemplateUseCase,
    RemoveTemplateUseCase,
    CheckTemplateUsageUseCase,
    FindTemplateLinesUseCase,
    FindTemplateLineUseCase,
    BulkTemplateLineOperationsUseCase,
    DuplicateTemplateUseCase,
  ],
  exports: [
    SupabaseBudgetTemplateRepository,
    FindAllTemplatesUseCase,
    FindTemplateUseCase,
    FindTemplateLinesUseCase,
    CheckTemplateUsageUseCase,
    CreateTemplateUseCase,
    UpdateTemplateUseCase,
    RemoveTemplateUseCase,
    DuplicateTemplateUseCase,
    BulkTemplateLineOperationsUseCase,
  ],
})
export class BudgetTemplateModule {}
