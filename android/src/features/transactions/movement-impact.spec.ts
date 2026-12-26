import type { BudgetLine, Transaction } from "pulpe-shared";

import {
  COMPTE_COURANT,
  DUPONT,
  separatedAccounts,
} from "@/core/testing/net-worth-accounts";
import { accountFigure } from "@/features/budget-details/components/impact-confirm-sheet";
import type { EffectContext } from "@/features/budget-details/month-impact";

import {
  computeMovementImpact,
  impactNote,
  movementImpactContent,
} from "./movement-impact";

jest.mock("@/core/ui/amount-visibility", () => ({
  areAmountsHidden: jest.fn(() => false),
}));

function impactOf(input: Parameters<typeof computeMovementImpact>[0]) {
  const impact = computeMovementImpact(input);
  if (impact === null) throw new Error("expected an impact to announce");
  return impact;
}

const rent = {
  id: "rent",
  name: "Loyer",
  kind: "expense",
  amount: 100,
  checkedAt: null,
} as BudgetLine;
const salary = {
  id: "salary",
  name: "Salaire",
  kind: "income",
  amount: 1000,
  checkedAt: null,
} as BudgetLine;
const lines = [rent, salary];

describe("computeMovementImpact", () => {
  it("lowers the disponible by an uncovered expense", () => {
    const impact = impactOf({
      lines,
      transactions: [],
      rollover: 0,
      draft: { kind: "expense", amount: 80, lineId: null },
    });

    expect(impact).toMatchObject({
      before: 900,
      after: 820,
      delta: -80,
      tone: "over",
      lineBefore: null,
    });
    expect(impactNote(impact, undefined)).toEqual({ kind: "uncovered" });
  });

  it("leaves the disponible alone when the prévision has room", () => {
    const impact = impactOf({
      lines,
      transactions: [],
      rollover: 0,
      draft: { kind: "expense", amount: 40, lineId: "rent" },
    });

    expect(impact).toMatchObject({ delta: 0, tone: "neutral", lineAfter: 60 });
    expect(impactNote(impact, rent)).toEqual({
      kind: "covered",
      lineName: "Loyer",
      before: 100,
      after: 60,
    });
  });

  it("lowers it by the surplus once the prévision is exceeded", () => {
    const impact = impactOf({
      lines,
      transactions: [],
      rollover: 0,
      draft: { kind: "expense", amount: 130, lineId: "rent" },
    });

    expect(impact.delta).toBe(-30);
    expect(impactNote(impact, rent)).toEqual({
      kind: "overLine",
      lineName: "Loyer",
    });
  });

  it("raises it by an income and swaps out the movement being edited", () => {
    const edited = {
      id: "tx",
      kind: "expense",
      amount: 50,
      budgetLineId: null,
    } as Transaction;

    const raise = impactOf({
      lines,
      transactions: [],
      rollover: 0,
      draft: { kind: "income", amount: 25, lineId: null },
    });
    const swap = impactOf({
      lines,
      transactions: [edited],
      rollover: 0,
      replacingId: "tx",
      draft: { kind: "expense", amount: 70, lineId: null },
    });

    expect(raise).toMatchObject({ delta: 25, tone: "ok" });
    expect(impactNote(raise, undefined)).toBeNull();
    expect(swap).toMatchObject({ before: 850, after: 830, delta: -20 });
  });
});

describe("« Déjà sur mon compte » on an edit", () => {
  const [courant, dupont] = separatedAccounts();
  const livret = {
    ...dupont,
    id: "livret",
    name: "Livret",
    latestValue: 3000,
  };
  const saving = (checkedAt: string | null) =>
    ({
      id: "tx",
      kind: "saving",
      amount: 500,
      budgetLineId: null,
      accountId: null,
      assetId: "livret",
      checkedAt,
    }) as Transaction;
  const edit = (stored: Transaction, isChecked: boolean, amount = 500) =>
    computeMovementImpact({
      lines,
      transactions: [stored],
      rollover: 0,
      context: {
        accounts: [courant, livret],
        rates: {},
        baseCurrency: "CHF",
        separatedIds: new Set(),
        accountNames: new Map(),
      },
      replacingId: "tx",
      draft: {
        kind: "saving",
        amount,
        lineId: null,
        assetId: "livret",
        isChecked,
      },
    });

  it("announces the account it moves when only the check changes", () => {
    expect(edit(saving(null), true)).toMatchObject({
      delta: 0,
      onceChecked: false,
      accounts: [{ name: "Livret", before: 3000, after: 3500 }],
    });
  });

  it("says nothing of what remains when only the check changes", () => {
    const stored = {
      id: "tx",
      kind: "expense",
      amount: 40,
      budgetLineId: "rent",
      checkedAt: null,
    } as Transaction;
    const noteOf = (amount: number) =>
      impactNote(
        impactOf({
          lines,
          transactions: [stored],
          rollover: 0,
          replacingId: "tx",
          draft: { kind: "expense", amount, lineId: "rent", isChecked: true },
        }),
        rent,
      );

    expect(noteOf(40)).toBeNull();
    expect(noteOf(50)).toMatchObject({ before: 60, after: 50 });
  });

  it("waits for the check once it is taken back, and says nothing when nothing changed", () => {
    const checked = saving("2026-11-10T08:00:00.000Z");

    expect(edit(checked, false, 600)?.onceChecked).toBe(true);
    expect(edit(checked, true)).toBeNull();
  });
});

describe("a movement on a separated account (PUL-389 CA24 to CA28)", () => {
  const salary6000 = {
    id: "salaire",
    name: "Salaire",
    kind: "income",
    amount: 6000,
    checkedAt: "2026-11-01T08:00:00.000Z",
  } as BudgetLine;
  const context = (assets = separatedAccounts()): EffectContext => ({
    accounts: assets,
    rates: {},
    baseCurrency: "CHF",
    separatedIds: new Set([DUPONT]),
    accountNames: new Map(assets.map((asset) => [asset.id, asset.name])),
  });
  const courses = (accountId: string, isChecked = true) =>
    impactOf({
      lines: [salary6000],
      transactions: [],
      rollover: 0,
      context: context(),
      draft: {
        kind: "expense",
        amount: 80,
        lineId: null,
        accountId,
        isChecked,
      },
    });
  const t = (key: string, options?: Record<string, unknown>) =>
    jest
      .requireActual("@/core/i18n/i18n")
      .translateForLocale("fr", key, options);

  it("CA24 lowers the disponible for an account of the budget, with no account line", () => {
    const impact = courses(COMPTE_COURANT);

    expect(impact).toMatchObject({
      before: 6000,
      after: 5920,
      delta: -80,
      tone: "over",
      accounts: [],
    });
    expect(
      movementImpactContent(t, impact, undefined, "CHF", "expense"),
    ).toMatchObject({
      title: "Ton disponible baisse de 80",
    });
  });

  it("CA24 keeps the disponible and names the separated account that moves", () => {
    const impact = courses(DUPONT);
    const block = movementImpactContent(t, impact, undefined, "CHF", "expense");

    expect(impact).toMatchObject({
      before: 6000,
      after: 6000,
      tone: "neutral",
    });
    expect(block.title).toBe("Ton disponible ne bouge pas");
    expect(block.accounts).toEqual([
      {
        accountId: DUPONT,
        label: "Chantier Dupont",
        before: 20_000,
        after: 19_920,
        currency: "CHF",
      },
    ]);
    expect(block.pendingLabel).toBeUndefined();
    expect(courses(COMPTE_COURANT)).toMatchObject({ accounts: [] });
  });

  it("CA25 waits for the check: « Une fois pointée : », « pointé » for an income", () => {
    const pending = courses(DUPONT, false);
    const pendingBlock = movementImpactContent(
      t,
      pending,
      undefined,
      "CHF",
      "expense",
    );
    const income = impactOf({
      lines: [salary6000],
      transactions: [],
      rollover: 0,
      context: context(),
      draft: { kind: "income", amount: 80, lineId: null, accountId: DUPONT },
    });

    expect(pendingBlock.pendingLabel).toBe("Une fois pointée :");
    expect(pendingBlock.accounts?.[0]).toMatchObject({
      before: 20_000,
      after: 19_920,
    });
    expect(
      movementImpactContent(t, income, undefined, "CHF", "income").pendingLabel,
    ).toBe("Une fois pointé :");
  });

  it("CA26 goes below zero without blocking, and reads a debt as what is left owed", () => {
    const [courant, dupont] = separatedAccounts();
    const charpente = impactOf({
      lines: [salary6000],
      transactions: [],
      rollover: 0,
      context: context([courant, dupont]),
      draft: {
        kind: "expense",
        amount: 25_000,
        lineId: null,
        accountId: DUPONT,
        isChecked: true,
      },
    });
    const carte = {
      ...dupont,
      id: "carte",
      name: "Carte pro",
      direction: "owe" as const,
      latestValue: 0,
    };
    const owed = impactOf({
      lines: [salary6000],
      transactions: [],
      rollover: 0,
      context: {
        ...context([courant, carte]),
        separatedIds: new Set(["carte"]),
      },
      draft: {
        kind: "expense",
        amount: 300,
        lineId: null,
        accountId: "carte",
        isChecked: true,
      },
    });

    expect(charpente.accounts[0]).toMatchObject({
      before: 20_000,
      after: -5000,
    });
    expect(
      movementImpactContent(t, owed, undefined, "CHF", "expense").accounts,
    ).toEqual([
      {
        accountId: "carte",
        label: "Reste dû sur Carte pro",
        before: 0,
        after: 300,
        currency: "CHF",
      },
    ]);
  });

  it("CA27 moving « Menuisier » out of Chantier Dupont says both sides, and nothing else changes nothing", () => {
    const menuisier = {
      id: "menuisier",
      kind: "expense",
      amount: 5000,
      budgetLineId: null,
      accountId: DUPONT,
      checkedAt: "2026-11-10T08:00:00.000Z",
    } as Transaction;
    const assets = separatedAccounts([{}, { latestValue: 15_000 }]);
    const input = {
      lines: [salary6000],
      transactions: [menuisier],
      rollover: 0,
      separatedIds: new Set([DUPONT]),
      context: context(assets),
      replacingId: "menuisier",
    };

    const moved = impactOf({
      ...input,
      draft: {
        kind: "expense",
        amount: 5000,
        lineId: null,
        accountId: COMPTE_COURANT,
        isChecked: true,
      },
    });

    expect(moved).toMatchObject({ before: 6000, after: 1000, delta: -5000 });
    expect(moved.accounts).toEqual([
      expect.objectContaining({
        name: "Compte courant",
        before: 5000,
        after: 0,
      }),
      expect.objectContaining({
        name: "Chantier Dupont",
        before: 15_000,
        after: 20_000,
      }),
    ]);
    expect(
      computeMovementImpact({
        ...input,
        draft: {
          kind: "expense",
          amount: 5000,
          lineId: null,
          accountId: DUPONT,
          isChecked: true,
        },
      }),
    ).toBeNull();
  });

  it("CA28 hides the figures and keeps the names with the amounts hidden", () => {
    const block = movementImpactContent(
      t,
      courses(DUPONT),
      undefined,
      "CHF",
      "expense",
    );
    const { areAmountsHidden } = jest.requireMock(
      "@/core/ui/amount-visibility",
    );
    areAmountsHidden.mockReturnValue(true);

    const reading = t("budgets.impact.accountReading", {
      name: block.accounts?.[0]?.label,
      before: accountFigure(20_000, "CHF", "CHF"),
      after: accountFigure(19_920, "CHF", "CHF"),
    });

    expect(reading).toBe("Chantier Dupont, avant •••, après •••.");
    areAmountsHidden.mockReturnValue(false);
  });

  it("CA29 says the surplus of a separated prévision leaves its account", () => {
    const carreleur = {
      id: "carreleur",
      name: "Carreleur",
      kind: "expense",
      amount: 3000,
      accountId: DUPONT,
      checkedAt: null,
    } as BudgetLine;
    const impact = impactOf({
      lines: [salary6000, carreleur],
      transactions: [],
      rollover: 0,
      context: context(),
      draft: {
        kind: "expense",
        amount: 3500,
        lineId: "carreleur",
        isChecked: true,
      },
    });

    expect(impact.tone).toBe("neutral");
    expect(impactNote(impact, carreleur, "Chantier Dupont")).toEqual({
      kind: "overLine",
      lineName: "Carreleur",
      accountName: "Chantier Dupont",
    });
    expect(
      movementImpactContent(
        t,
        impact,
        carreleur,
        "CHF",
        "expense",
        "Chantier Dupont",
      ).note,
    ).toBe("Carreleur est dépassée : le surplus sort de Chantier Dupont.");
  });
});

describe("a free movement with a counterpart (PUL-396)", () => {
  const salary6000 = {
    id: "salaire",
    name: "Salaire",
    kind: "income",
    amount: 6000,
    checkedAt: "2026-11-01T08:00:00.000Z",
  } as BudgetLine;
  const assets = separatedAccounts();
  const context: EffectContext = {
    accounts: assets,
    rates: {},
    baseCurrency: "CHF",
    separatedIds: new Set([DUPONT]),
    accountNames: new Map(assets.map((asset) => [asset.id, asset.name])),
  };
  const saving = (assetId: string | null) =>
    impactOf({
      lines: [salary6000],
      transactions: [],
      rollover: 0,
      context,
      draft: {
        kind: "saving",
        amount: 4500,
        lineId: null,
        accountId: COMPTE_COURANT,
        assetId,
        isChecked: true,
      },
    });

  it("lowers the disponible by 4 500 and moves both accounts", () => {
    const impact = saving(DUPONT);

    expect(impact).toMatchObject({ before: 6000, after: 1500, delta: -4500 });
    expect(impact.accounts).toEqual([
      expect.objectContaining({
        name: "Compte courant",
        before: 5000,
        after: 500,
      }),
      expect.objectContaining({
        name: "Chantier Dupont",
        before: 20_000,
        after: 24_500,
      }),
    ]);
  });

  // Without a counterpart only the disponible says it: no account line (CA24).
  it("names no account without a counterpart", () => {
    const impact = saving(null);

    expect(impact.delta).toBe(-4500);
    expect(impact.accounts).toEqual([]);
  });
});
