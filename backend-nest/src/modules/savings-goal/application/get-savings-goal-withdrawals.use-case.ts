import { Injectable } from '@nestjs/common';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import {
  moneyDifference,
  periodIndex,
  type SavingsGoalPlannedWithdrawal,
  type SavingsGoalPlanOnlyWithdrawal,
  type SavingsGoalWithdrawal,
} from 'pulpe-shared';
import type { SavingsGoalLedger } from '../domain/savings-goal.entity';

export interface SavingsGoalWithdrawalsReadModel {
  withdrawals: SavingsGoalWithdrawal[];
  planned: SavingsGoalPlannedWithdrawal[];
  planOnly: SavingsGoalPlanOnlyWithdrawal[];
}

/**
 * Le suivi des retraits d'un objectif (PUL-329) : Prévisions, progression de
 * leur réalisation et historique des Réels du plus récent au plus ancien.
 */
@Injectable()
export class GetSavingsGoalWithdrawalsUseCase {
  constructor(private readonly repo: SupabaseSavingsGoalRepository) {}

  async execute(goalId: string): Promise<SavingsGoalWithdrawalsReadModel> {
    const ledger = await this.repo.findLedger(goalId);
    const withdrawals = ledger.withdrawals
      .map(({ month: _month, year: _year, ...withdrawal }) => withdrawal)
      .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));

    const realizedByLine = new Map<string, number>();
    for (const withdrawal of withdrawals) {
      if (!withdrawal.budgetLineId) continue;
      realizedByLine.set(
        withdrawal.budgetLineId,
        (realizedByLine.get(withdrawal.budgetLineId) ?? 0) + withdrawal.amount,
      );
    }

    const planned = ledger.plannedWithdrawals
      .map((record) => this.toPlannedWithdrawal(record, realizedByLine))
      .sort((a, b) => periodIndex(a) - periodIndex(b));

    const planOnly = ledger.planWithdrawals
      .map((record) => ({
        planWithdrawalId: record.id,
        name: ledger.goal.name,
        month: record.month,
        year: record.year,
        plannedAmount: record.amount,
        origin: 'plan_only' as const,
      }))
      .sort((a, b) => periodIndex(a) - periodIndex(b));

    return { withdrawals, planned, planOnly };
  }

  private toPlannedWithdrawal(
    record: SavingsGoalLedger['plannedWithdrawals'][number],
    realizedByLine: ReadonlyMap<string, number>,
  ): SavingsGoalPlannedWithdrawal {
    const realizedAmount = realizedByLine.get(record.id) ?? 0;
    const remainingAmount = Math.max(
      0,
      moneyDifference(record.amount, realizedAmount),
    );
    return {
      budgetLineId: record.id,
      budgetId: record.budgetId,
      name: record.name,
      month: record.month,
      year: record.year,
      plannedAmount: record.amount,
      realizedAmount,
      remainingAmount,
      origin: record.origin,
      status:
        realizedAmount === 0
          ? 'planned'
          : remainingAmount > 0
            ? 'partially_realized'
            : 'realized',
    };
  }
}
