import type { BudgetLine, BudgetTemplate, TemplateLine } from "pulpe-shared";

import { budgetLine } from "@/core/testing/budget-line";
import { DUPONT, separatedAccounts } from "@/core/testing/net-worth-accounts";
import { NO_EFFECT_CONTEXT } from "@/features/budget-details/month-impact";

import {
  canCreateTemplate,
  defaultFirst,
  defaultTemplate,
  MAX_TEMPLATES,
  propagationAvailableImpact,
  propagationBudgetCount,
  propagationCurrentPeriod,
  type TemplateUsage,
  templateAvailable,
  templateLineCount,
  templateLineSections,
  templateStartEffect,
} from "./template-vm";

function line(overrides: Partial<TemplateLine> = {}): TemplateLine {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    templateId: "22222222-2222-4222-8222-222222222222",
    savingsGoalId: null,
    assetId: null,
    name: "Loyer",
    amount: 1200,
    kind: "expense",
    recurrence: "fixed",
    description: "",
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

function usage(budgets: { month: number; year: number }[] = []): TemplateUsage {
  return {
    isUsed: budgets.length > 0,
    budgetCount: budgets.length,
    budgets: budgets.map((budget, index) => ({
      id: `budget-${index}`,
      month: budget.month,
      year: budget.year,
      description: "",
    })),
  };
}

describe("templateLineSections", () => {
  it("puts income first and drops the empty natures", () => {
    const sections = templateLineSections([
      line({ kind: "saving", amount: 300 }),
      line({ kind: "income", amount: 5000 }),
    ]);

    expect(sections.map((section) => section.kind)).toEqual([
      "income",
      "saving",
    ]);
    expect(sections.map((section) => section.total)).toEqual([5000, 300]);
  });
});

describe("propagationBudgetCount", () => {
  const now = new Date(2026, 7, 11);

  it("ignores the months already gone", () => {
    const count = propagationBudgetCount(
      usage([
        { month: 6, year: 2026 },
        { month: 8, year: 2026 },
        { month: 9, year: 2026 },
      ]),
      null,
      now,
    );

    expect(count).toBe(2);
  });

  it("counts the current month", () => {
    expect(
      propagationBudgetCount(usage([{ month: 8, year: 2026 }]), null, now),
    ).toBe(1);
  });

  it("crosses the year boundary", () => {
    expect(
      propagationBudgetCount(usage([{ month: 1, year: 2027 }]), null, now),
    ).toBe(1);
  });

  describe("with a payday", () => {
    const july = { month: 7, year: 2026 };
    const august = { month: 8, year: 2026 };
    const september = { month: 9, year: 2026 };

    it("still counts the previous month's budget before a first-quinzaine payday", () => {
      const beforePayday = new Date(2026, 7, 3);

      expect(
        propagationBudgetCount(usage([july, august]), 5, beforePayday),
      ).toBe(2);
      expect(propagationBudgetCount(usage([july]), 5, beforePayday)).toBe(1);
    });

    it("moves to the next period on a first-quinzaine payday", () => {
      const onPayday = new Date(2026, 7, 5);

      expect(propagationBudgetCount(usage([july, august]), 5, onPayday)).toBe(
        1,
      );
    });

    it("keeps the current budget until a second-quinzaine payday", () => {
      const dayBefore = new Date(2026, 7, 26);

      expect(
        propagationBudgetCount(usage([august, september]), 27, dayBefore),
      ).toBe(2);
    });

    it("drops the month once a second-quinzaine payday has passed", () => {
      const onPayday = new Date(2026, 7, 27);

      expect(
        propagationBudgetCount(usage([august, september]), 27, onPayday),
      ).toBe(1);
    });

    it("rolls a late-December payday over into January", () => {
      const afterPayday = new Date(2026, 11, 28);

      expect(
        propagationBudgetCount(
          usage([
            { month: 12, year: 2026 },
            { month: 1, year: 2027 },
          ]),
          27,
          afterPayday,
        ),
      ).toBe(1);
    });

    it("falls back to the calendar month without a payday", () => {
      const beforePayday = new Date(2026, 7, 3);

      expect(propagationBudgetCount(usage([july]), null, beforePayday)).toBe(0);
      expect(
        propagationBudgetCount(usage([july]), undefined, beforePayday),
      ).toBe(0);
    });
  });
});

describe("canCreateTemplate", () => {
  it("closes at the ceiling", () => {
    expect(canCreateTemplate(MAX_TEMPLATES - 1)).toBe(true);
    expect(canCreateTemplate(MAX_TEMPLATES)).toBe(false);
  });
});

describe("propagationCurrentPeriod", () => {
  const now = new Date(2026, 7, 11);

  it("names the current period when a budget of the model covers it", () => {
    expect(
      propagationCurrentPeriod(usage([{ month: 8, year: 2026 }]), null, now),
    ).toEqual({ month: 8, year: 2026 });
  });

  it("is null when the current month was not built from the model", () => {
    expect(
      propagationCurrentPeriod(usage([{ month: 9, year: 2026 }]), null, now),
    ).toBeNull();
  });
});

describe("templateAvailable", () => {
  it("is income minus everything that leaves, savings included", () => {
    expect(
      templateAvailable([
        line({ kind: "income", amount: 5000 }),
        line({ kind: "expense", amount: 1200 }),
        line({ kind: "saving", amount: 300 }),
      ]),
    ).toBe(3500);
  });
});

describe("propagationAvailableImpact", () => {
  const monthLine = (overrides: Partial<BudgetLine>) =>
    budgetLine({
      id: "month-rent",
      budgetId: "b",
      templateLineId: "tpl-rent",
      name: "Loyer",
      amount: 1200,
      recurrence: "fixed",
      ...overrides,
    });
  const ledgerWith = (lines: BudgetLine[]) => ({
    lines,
    transactions: [],
    rollover: 0,
  });

  it("shows the disponible before and after the month follows the line", () => {
    const impact = propagationAvailableImpact(
      ledgerWith([monthLine({})]),
      "tpl-rent",
      { amount: 1300, kind: "expense" },
    );

    expect(impact?.delta).toBe(-100);
    expect(impact?.after).toBe((impact?.before ?? 0) - 100);
  });

  it("moves the account opposite a pointed copy when the edit changes it", () => {
    const impact = propagationAvailableImpact(
      ledgerWith([monthLine({ checkedAt: "2026-11-10T10:00:00.000Z" })]),
      "tpl-rent",
      { amount: 1200, kind: "expense", assetId: DUPONT },
      { ...NO_EFFECT_CONTEXT, accounts: separatedAccounts() },
    );

    expect(impact?.accounts).toContainEqual(
      expect.objectContaining({ accountId: DUPONT, before: 20_000 }),
    );
  });

  it("is null when the month's copy was changed by hand", () => {
    expect(
      propagationAvailableImpact(
        ledgerWith([monthLine({ isManuallyAdjusted: true })]),
        "tpl-rent",
        { amount: 1300, kind: "expense" },
      ),
    ).toBeNull();
  });
});

describe("templateStartEffect (PUL-389 CA21)", () => {
  const separated = new Set(["dupont"]);
  const salary = line({ id: "salary", kind: "income", amount: 6000 });

  it("counts a line of the budget in the starting disponible", () => {
    const effect = templateStartEffect([salary], separated, null, {
      kind: "expense",
      amount: 200,
      accountId: null,
    });

    expect(effect).toMatchObject({ before: 6000, after: 5800, tone: "over" });
  });

  it("leaves the starting disponible alone for a line of a separated account", () => {
    const effect = templateStartEffect([salary], separated, null, {
      kind: "expense",
      amount: 200,
      accountId: "dupont",
    });

    expect(effect).toMatchObject({
      before: 6000,
      after: 6000,
      tone: "neutral",
    });
  });
});

describe("templateLineCount", () => {
  it("counts the lines of the separated accounts with the budget's", () => {
    const view = {
      lines: [line(), line()],
      separatedAccounts: [{ lines: [line()] }, { lines: [line(), line()] }],
    };

    expect(templateLineCount(view)).toBe(5);
  });
});

describe("the default template", () => {
  const [a, b, c] = [
    { id: "a" },
    { id: "b", isDefault: true },
    { id: "c", isDefault: false },
  ] as BudgetTemplate[];

  it("is what new months start from, the first one standing in for it", () => {
    expect(defaultTemplate([a, b, c])).toBe(b);
    expect(defaultTemplate([a, c])).toBe(a);
    expect(defaultTemplate([])).toBeUndefined();
  });

  it("leads the list, the others in the server's order", () => {
    expect(defaultFirst([a, c, b])).toEqual([b, a, c]);
  });
});
