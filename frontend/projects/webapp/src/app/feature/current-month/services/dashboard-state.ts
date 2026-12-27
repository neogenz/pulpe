export interface HistoryDataPoint {
  id: string;
  month: number;
  year: number;
  income: number;
  // As the API sends it, savings included. Where the two are shown side by
  // side, read `historyData()`, which subtracts them.
  expenses: number;
  savings: number;
}

export interface UpcomingMonthForecast {
  month: number;
  year: number;
  hasBudget: boolean;
  income: number | null;
  expenses: number | null;
  savings: number | null;
}

/**
 * The month that just closed. What it carries over comes from the current
 * budget, whose `rollover` is where the closed month ended.
 */
export interface MonthRecap {
  budgetId: string;
  month: number;
  year: number;
  income: number;
  expenses: number;
  // The month's own result (`ending_balance`): income − expenses, without the
  // report it inherited.
  endingBalance: number;
  outcome: 'saved' | 'overspent' | 'balanced';
  carriedOver: number;
  startingAvailable: number;
}
