import type { Transaction } from "pulpe-shared";

/** An unpointed expense attached to no forecast. */
export function movement(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "movement-1",
    budgetId: "budget-1",
    budgetLineId: null,
    name: "Mouvement",
    amount: 10,
    kind: "expense",
    transactionDate: "2026-11-02T10:00:00.000Z",
    checkedAt: null,
    createdAt: "2026-11-02T10:00:00.000Z",
    updatedAt: "2026-11-02T10:00:00.000Z",
    ...overrides,
  };
}
