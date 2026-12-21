import { Service } from '@angular/core';
import type { Transaction, BudgetLine } from 'pulpe-shared';
import type { TableRowItem } from './table-items.view-model';
import type { BudgetViewMode } from './budget-view-mode';
import { buildViewData, type LinkedAssets } from './budget-item-data-builder';

@Service({ autoProvided: false })
export class BudgetItemDataProvider {
  provideTableData(params: {
    budgetLines: BudgetLine[];
    transactions: Transaction[];
    openingBalance?: number;
    viewMode?: BudgetViewMode;
    searchText?: string;
    postpone?: { hasNextMonthBudget: boolean; nextMonthLabel: string };
    savingsWithdrawalOriginLabel?: string;
    linkedAssets?: LinkedAssets;
  }): TableRowItem[] {
    return buildViewData(params);
  }
}
