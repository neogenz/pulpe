import type { BudgetLine, Transaction } from "pulpe-shared";

import {
  ANCIEN,
  COMPTE_COURANT,
  REVOLUT,
  transferAccounts,
} from "@/core/testing/net-worth-accounts";

import {
  impactBetween,
  impactOfRemoving,
  NO_EFFECT_CONTEXT,
  transferEffectOf,
} from "./month-impact";

function line(
  id: string,
  kind: BudgetLine["kind"],
  amount: number,
): BudgetLine {
  return {
    id,
    budgetId: "b",
    templateLineId: null,
    savingsGoalId: null,
    assetId: null,
    name: id,
    amount,
    kind,
    recurrence: "one_off",
    isManuallyAdjusted: false,
    checkedAt: null,
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
  };
}

function transaction(budgetLineId: string | null, amount: number): Transaction {
  return {
    id: `t-${amount}`,
    budgetId: "b",
    budgetLineId,
    name: "t",
    amount,
    kind: "expense",
    transactionDate: "2026-11-05T10:00:00.000Z",
    checkedAt: null,
    createdAt: "2026-11-05T10:00:00.000Z",
    updatedAt: "2026-11-05T10:00:00.000Z",
  };
}

const income = line("salaire", "income", 3000);

describe("impactOfRemoving", () => {
  it("raises the disponible by an untouched prévision", () => {
    const ledger = {
      lines: [income, line("cadeau", "expense", 80)],
      transactions: [],
      rollover: 0,
    };

    expect(impactOfRemoving(ledger, "cadeau")).toEqual({
      before: 2920,
      after: 3000,
      delta: 80,
      tone: "ok",
    });
  });

  it("keeps the movements, Hors prévision", () => {
    const ledger = {
      lines: [income, line("courses", "expense", 500)],
      transactions: [transaction("courses", 300)],
      rollover: 0,
    };

    // The planned 500 goes, the 300 spent stays against the month.
    expect(impactOfRemoving(ledger, "courses")).toMatchObject({
      before: 2500,
      after: 2700,
      tone: "ok",
    });
  });

  it("says nothing moves when the prévision was already fully spent", () => {
    const ledger = {
      lines: [income, line("courses", "expense", 300)],
      transactions: [transaction("courses", 300)],
      rollover: 0,
    };

    expect(impactOfRemoving(ledger, "courses").tone).toBe("neutral");
  });
});

describe("impactBetween", () => {
  it("is over when the disponible drops", () => {
    const before = { lines: [income], transactions: [], rollover: 0 };
    const after = {
      ...before,
      lines: [income, line("x", "expense", 40)],
    };

    expect(impactBetween(before, after)).toMatchObject({
      delta: -40,
      tone: "over",
    });
  });
});

describe("transferEffectOf (PUL-393 CA2, CA10)", () => {
  const accounts = transferAccounts();
  const context = { ...NO_EFFECT_CONTEXT, accounts, rates: { EUR: 0.94 } };
  const now = "2026-11-12T09:00:00.000Z";
  const noted = (amount: number, transferredAt: string) => ({
    amount,
    fromAssetId: COMPTE_COURANT,
    toAssetId: REVOLUT,
    transferredAt,
    isCreation: false,
  });

  it("moves two accounts and leaves the disponible neutral", () => {
    const effect = transferEffectOf(context, null, noted(600, now));

    expect(effect).toMatchObject({
      before: 0,
      after: 0,
      delta: 0,
      tone: "neutral",
      onceChecked: false,
    });
    expect(
      effect?.accounts.map((a) => [a.accountId, a.before, a.after]),
    ).toEqual([
      [COMPTE_COURANT, 5000, 4400],
      [REVOLUT, 200, 800],
    ]);
  });

  it("names the entry that already holds a transfer dated before it", () => {
    const effect = transferEffectOf(
      context,
      null,
      noted(600, "2026-11-09T23:00:00.000Z"),
    );

    expect(effect?.accounts).toContainEqual(
      expect.objectContaining({
        accountId: REVOLUT,
        before: 200,
        after: 200,
        includedIn: new Date(2026, 10, 11, 10).toISOString(),
      }),
    );
  });

  it("gives no line for an archived end", () => {
    const effect = transferEffectOf(context, null, {
      ...noted(600, now),
      toAssetId: ANCIEN,
    });

    expect(effect?.accounts.map((a) => a.accountId)).toEqual([COMPTE_COURANT]);
  });

  it("says nothing when nothing changes", () => {
    const same = noted(600, now);

    expect(transferEffectOf(context, same, { ...same })).toBeNull();
  });
});
