export interface CalendarMonth {
  id: string;
  /** 1 to 12. */
  month: number;
  year: number;
  /** "Janvier 2025" */
  displayName: string;
  hasContent: boolean;
  /** What is left of the month's budget. */
  value?: number;
  status: 'positive' | 'negative' | 'neutral';
  /** "27 fév - 26 mars", when the budget does not run on the calendar month. */
  period?: string;
}

export interface CalendarYear {
  year: number;
  months: CalendarMonth[];
}
