import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { SupabaseDemoRepository } from '../infrastructure/persistence/supabase-demo.repository';
import { buildDemoRows } from '../domain/demo-rows';

@Injectable()
export class GenerateDemoDataUseCase {
  constructor(
    private readonly repo: SupabaseDemoRepository,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    @InjectPinoLogger(GenerateDemoDataUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    userId: string,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<void> {
    this.logger.info({ userId }, 'Starting demo data generation');

    const rows = buildDemoRows(userId, new Date());
    await this.repo.insertAll(userId, rows, supabase);
    await this.budgetRecalculation.recalculate(
      rows.budgets.map(({ id }) => id),
    );

    this.logger.info({ userId }, 'Demo data generation completed');
  }
}
