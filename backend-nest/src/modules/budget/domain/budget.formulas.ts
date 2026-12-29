export function fieldsRequireAggregates(fields: readonly string[]): boolean {
  return fields.some((f) =>
    ['totalExpenses', 'totalSavings', 'totalIncome', 'remaining'].includes(f),
  );
}

export function fieldsRequireRollover(fields: readonly string[]): boolean {
  return fields.includes('rollover') || fields.includes('remaining');
}
