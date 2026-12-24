import { Injectable } from '@nestjs/common';
import {
  type Budget as BudgetApi,
  type BudgetLine as BudgetLineApi,
  type BudgetSparse,
  type Transaction as TransactionApi,
  type BudgetDetailsResponse,
  type BudgetWithDetails as BudgetWithDetailsApi,
  type BudgetExportResponse,
  type EarlierSeparatedMovementsResponse,
  BudgetFormulas,
} from 'pulpe-shared';
import {
  mapBudgetLineToApi,
  mapBudgetLinesToApi,
} from '@common/utils/budget-line-api.mapper';
import {
  mapBudgetToApi,
  mapBudgetsToApi,
} from '@common/utils/budget-api.mapper';
import {
  mapTransactionToApi,
  mapTransactionsToApi,
} from '@common/utils/transaction-api.mapper';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import type { BudgetLine } from '@modules/budget-line/domain/budget-line.entity';
import type {
  Budget,
  BudgetAggregates,
  BudgetWithRemaining,
  BudgetWithDetails,
  BudgetForExport,
  EarlierSeparatedMonth,
  SeparatedAccountSection,
  SparseBudgetItem,
} from '../../domain/budget.entity';

@Injectable()
export class BudgetMapper {
  toApi(entity: Budget | BudgetWithRemaining): BudgetApi {
    return mapBudgetToApi(entity);
  }

  toApiList(entities: (Budget | BudgetWithRemaining)[]): BudgetApi[] {
    return mapBudgetsToApi(entities);
  }

  toSparseApi(
    entity: Budget,
    requestedFields: string[],
    aggregates?: BudgetAggregates,
    rollover?: number,
  ): BudgetSparse {
    const sparse: BudgetSparse = { id: entity.id };

    if (requestedFields.includes('month')) sparse.month = entity.month;
    if (requestedFields.includes('year')) sparse.year = entity.year;
    if (requestedFields.includes('rollover') && rollover !== undefined) {
      sparse.rollover = rollover;
    }

    if (aggregates) {
      if (requestedFields.includes('totalExpenses')) {
        sparse.totalExpenses = aggregates.totalExpenses;
      }
      if (requestedFields.includes('totalSavings')) {
        sparse.totalSavings = aggregates.totalSavings;
      }
      if (requestedFields.includes('totalIncome')) {
        sparse.totalIncome = aggregates.totalIncome;
      }
      if (requestedFields.includes('remaining')) {
        const available = BudgetFormulas.calculateAvailable(
          aggregates.totalIncome,
          rollover ?? 0,
        );
        sparse.remaining = BudgetFormulas.calculateEndingBalance(
          available,
          aggregates.totalExpenses,
        );
      }
    }

    return sparse;
  }

  toBudgetLineApi(entity: BudgetLine): BudgetLineApi {
    return mapBudgetLineToApi(entity);
  }

  toBudgetLineApiList(entities: BudgetLine[]): BudgetLineApi[] {
    return mapBudgetLinesToApi(entities);
  }

  toTransactionApi(entity: Transaction): TransactionApi {
    return mapTransactionToApi(entity);
  }

  toTransactionApiList(entities: Transaction[]): TransactionApi[] {
    return mapTransactionsToApi(entities);
  }

  toSparseApiList(items: SparseBudgetItem[]): BudgetSparse[] {
    return items.map((item) =>
      this.toSparseApi(
        item.budget,
        item.requestedFields,
        item.aggregates,
        item.rollover,
      ),
    );
  }

  toBudgetDetailsResponse(composite: BudgetWithDetails): BudgetDetailsResponse {
    return {
      success: true as const,
      data: {
        budget: {
          ...this.toApi(composite.budget),
          rollover: composite.rollover,
          previousBudgetId: composite.previousBudgetId,
        },
        transactions: this.toTransactionApiList(composite.transactions),
        budgetLines: this.toBudgetLineApiList(composite.budgetLines),
        separatedAccounts: this.toSeparatedAccountsApi(
          composite.separatedAccounts,
        ),
        history: composite.history ?? null,
        checkingDays: composite.checkingDays ?? {},
      },
    };
  }

  toEarlierSeparatedMovementsResponse(
    months: EarlierSeparatedMonth[],
  ): EarlierSeparatedMovementsResponse {
    return {
      success: true as const,
      data: months.map((month) => ({
        budgetId: month.budgetId,
        month: month.month,
        year: month.year,
        separatedAccounts: this.toSeparatedAccountsApi(month.separatedAccounts),
      })),
    };
  }

  private toSeparatedAccountsApi(sections: SeparatedAccountSection[]) {
    return sections.map((section) => ({
      accountId: section.accountId,
      accountName: section.accountName,
      transactions: this.toTransactionApiList(section.transactions),
      budgetLines: this.toBudgetLineApiList(section.budgetLines),
    }));
  }

  toExportItem(composite: BudgetForExport): BudgetWithDetailsApi {
    return {
      ...this.toApi(composite.budget),
      rollover: composite.rollover,
      previousBudgetId: composite.previousBudgetId,
      remaining: composite.remaining,
      transactions: this.toTransactionApiList(composite.transactions),
      budgetLines: this.toBudgetLineApiList(composite.budgetLines),
      separatedAccounts: this.toSeparatedAccountsApi(
        composite.separatedAccounts,
      ),
    };
  }

  toExportResponse(composites: BudgetForExport[]): BudgetExportResponse {
    return {
      success: true as const,
      data: {
        exportDate: new Date().toISOString(),
        totalBudgets: composites.length,
        budgets: composites.map((c) => this.toExportItem(c)),
      },
    };
  }
}
