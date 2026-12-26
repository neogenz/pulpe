import type { BudgetLine, Transaction } from "pulpe-shared";

import {
  countMovements,
  driftNames,
  driftTitle,
  filterMovements,
  isPointedNow,
  lineFact,
  periodCaption,
  startSubtitle,
  toPointMovementFact,
} from "./home-presentation";

const t = (key: string, options?: Record<string, unknown>) =>
  options === undefined ? key : `${key}:${JSON.stringify(options)}`;

function movement(id: string, rest: Partial<Transaction> = {}): Transaction {
  return {
    id,
    budgetId: "b",
    budgetLineId: null,
    name: id,
    amount: 10,
    kind: "expense",
    transactionDate: "2026-08-11T09:00:00.000Z",
    createdAt: "2026-08-11T09:00:00.000Z",
    updatedAt: "2026-08-11T09:00:00.000Z",
    checkedAt: null,
    ...rest,
  };
}

describe("drift row", () => {
  it("counts the overruns and lists their names", () => {
    expect(driftTitle(t, 3)).toBe('home.todo.drift:{"count":3}');
    expect(driftNames(["Courses", "Sorties"])).toBe("Courses, Sorties");
    expect(driftNames([])).toBe("");
  });
});

describe("startSubtitle", () => {
  it("counts what the two names leave out", () => {
    expect(startSubtitle(t, ["Loyer"], 1)).toBe("Loyer");
    expect(startSubtitle(t, ["Loyer", "Salaire"], 13)).toContain('"count":11');
  });
});

describe("lineFact", () => {
  const line = { kind: "saving", recurrence: "fixed" } as BudgetLine;

  it("says the overrun first, then what is left, then the rhythm", () => {
    expect(
      lineFact(t, line, { available: -5, allocated: 20 } as never, "CHF"),
    ).toMatchObject({ isOverrun: true, hasAmount: true });
    expect(
      lineFact(t, line, { available: 15, allocated: 20 } as never, "CHF").text,
    ).toContain("home.toPoint.left");
    expect(
      lineFact(t, line, { available: 20, allocated: 0 } as never, "CHF").text,
    ).toContain("home.toPoint.saving");
  });
});

describe("lineFact rhythm", () => {
  const rest = { available: 20, allocated: 0 } as never;

  it("reads « Lissé » for a spread prévision, its recurrence otherwise", () => {
    const spread = {
      kind: "expense",
      recurrence: "one_off",
      spreadGroupId: "g",
    } as BudgetLine;
    const plain = { ...spread, spreadGroupId: null } as BudgetLine;

    expect(lineFact(t, spread, rest, "CHF").text).toBe("budgets.detail.spread");
    expect(lineFact(t, plain, rest, "CHF").text).toBe(
      "vocabulary.recurrence.one_off",
    );
  });
});

describe("movement wording", () => {
  const now = new Date("2026-08-11T12:00:00.000Z");

  it("names the prévision, else « Épargne » or « Imprévu »", () => {
    const saving = movement("s", { kind: "saving" });

    expect(toPointMovementFact(t, "fr-CH", saving, undefined, false, now)).toBe(
      "home.movements.saving · aujourd'hui",
    );
    expect(
      toPointMovementFact(t, "fr-CH", movement("e", {}), undefined, false, now),
    ).toBe("budgets.detail.row.unplanned · aujourd'hui");
    expect(toPointMovementFact(t, "fr-CH", saving, "Courses", true, now)).toBe(
      "Courses home.toPoint.pointedNow",
    );
  });

  it("reads an older day as a short date", () => {
    const older = movement("o", {
      transactionDate: "2026-07-31T09:00:00.000Z",
    });

    expect(toPointMovementFact(t, "fr-CH", older, "Sorties", false, now)).toBe(
      "Sorties · 31 juil.",
    );
  });

  it("captions the day of the period, without the end date", () => {
    expect(periodCaption(t, { day: 10, totalDays: 31 })).toBe(
      'home.periodCaption:{"day":10,"total":31}',
    );
  });
});

describe("movements filter", () => {
  const all = [
    movement("free"),
    movement("planned", { budgetLineId: "l1", checkedAt: "2026-08-11" }),
  ];
  const lines = new Map([["l1", "Café du coin"]]);

  it("counts and keeps per chip", () => {
    expect(countMovements("unpointed", all)).toBe(1);
    expect(countMovements("unplanned", all)).toBe(1);
    expect(filterMovements("unplanned", "", all, lines)).toEqual([all[0]]);
  });

  it("searches names and forecast names, ignoring case and accents", () => {
    expect(filterMovements("all", "CAFE", all, lines)).toEqual([all[1]]);
    expect(filterMovements("all", "free", all, lines)).toEqual([all[0]]);
    expect(filterMovements("all", "zzz", all, lines)).toEqual([]);
  });
});

it("ends the « à l'instant » once the row is no longer pointed", () => {
  expect(isPointedNow(new Set(["a"]), "a", true)).toBe(true);
  expect(isPointedNow(new Set(["a"]), "a", false)).toBe(false);
});
