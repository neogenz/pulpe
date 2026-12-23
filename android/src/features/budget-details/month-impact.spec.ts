import type { BudgetLine, Transaction } from "pulpe-shared";

import {
  ANCIEN,
  COMPTE_COURANT,
  contractAssets,
  LIVRET,
  REVOLUT,
  transferAccounts,
} from "@/core/testing/net-worth-accounts";

import {
  impactBetween,
  NO_EFFECT_CONTEXT,
  spreadEffect,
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

const income = line("salaire", "income", 3000);

describe("spreadEffect", () => {
  it("counts what was already spent beside the share, once the server has freed it", () => {
    const insurance = line("assurance", "expense", 300);
    const spent = {
      id: "acompte",
      budgetLineId: "assurance",
      kind: "expense",
      amount: 120,
      checkedAt: null,
    } as Transaction;
    const ledger = {
      lines: [line("salaire", "income", 1300), insurance],
      transactions: [spent],
      rollover: 0,
    };

    expect(
      spreadEffect(ledger, NO_EFFECT_CONTEXT, insurance, 100),
    ).toMatchObject({ before: 1000, after: 1080, delta: 80, tone: "ok" });
    expect(
      spreadEffect(
        { ...ledger, transactions: [] },
        NO_EFFECT_CONTEXT,
        insurance,
        100,
      ),
    ).toMatchObject({ before: 1000, after: 1200 });
  });

  it("names the counterpart only while the prévision has no movement", () => {
    const saving = { ...line("epargne", "saving", 300), assetId: LIVRET };
    const context = { ...NO_EFFECT_CONTEXT, accounts: contractAssets() };
    const paid = {
      id: "versement",
      budgetLineId: "epargne",
      kind: "saving",
      amount: 50,
      assetId: LIVRET,
      checkedAt: "2026-11-10T08:00:00.000Z",
    } as Transaction;
    const spread = (transactions: Transaction[]) =>
      spreadEffect(
        { lines: [income, saving], transactions, rollover: 0 },
        context,
        saving,
        100,
      );

    expect(spread([])?.accounts).toMatchObject([{ accountId: LIVRET }]);
    // The 50 stay on the account beside the share: +100, not the +50 the
    // calculator reads from a movement still inside its prévision.
    expect(spread([paid])?.accounts).toEqual([]);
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
