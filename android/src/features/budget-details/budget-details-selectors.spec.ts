import type {
  BudgetLine,
  SeparatedAccountMovements,
  Transaction,
  TransactionKind,
} from "pulpe-shared";

import {
  checkedCounts,
  DEFAULT_FILTERS,
  detailsSections,
  freeTransactions,
  overrunTotal,
  pointedAllocatedTransactions,
  sectionTotals,
  separatedSections,
  type DetailsFilters,
} from "./budget-details-selectors";

const filters = (overrides: Partial<DetailsFilters> = {}): DetailsFilters => ({
  ...DEFAULT_FILTERS,
  checked: "all",
  ...overrides,
});

function line(
  id: string,
  kind: TransactionKind,
  amount: number,
  overrides: Partial<BudgetLine> = {},
): BudgetLine {
  return {
    id,
    budgetId: "budget-1",
    templateLineId: null,
    savingsGoalId: null,
    assetId: null,
    name: id,
    amount,
    kind,
    recurrence: "fixed",
    isManuallyAdjusted: false,
    checkedAt: null,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

function transaction(
  id: string,
  amount: number,
  overrides: Partial<Transaction> = {},
): Transaction {
  return {
    id,
    budgetId: "budget-1",
    budgetLineId: null,
    name: id,
    amount,
    kind: "expense",
    transactionDate: "2026-08-05T10:00:00.000Z",
    checkedAt: null,
    createdAt: "2026-08-05T10:00:00.000Z",
    updatedAt: "2026-08-05T10:00:00.000Z",
    ...overrides,
  };
}

function firstItem(lines: BudgetLine[], transactions: Transaction[]) {
  const [section] = detailsSections(lines, transactions, filters());
  return section?.items[0];
}

describe("detailsSections", () => {
  it("orders the sections income, saving, expense", () => {
    const sections = detailsSections(
      [
        line("a", "expense", 100),
        line("b", "income", 200),
        line("c", "saving", 50),
      ],
      [],
      filters(),
    );

    expect(sections.map((section) => section.kind)).toEqual([
      "income",
      "saving",
      "expense",
    ]);
  });

  it("drops a kind the filter excludes", () => {
    const sections = detailsSections(
      [line("a", "expense", 100), line("b", "income", 200)],
      [],
      filters({ kind: "income" }),
    );

    expect(sections).toHaveLength(1);
    expect(sections[0]?.kind).toBe("income");
  });

  it("keeps only what is left to point", () => {
    const sections = detailsSections(
      [
        line("done", "expense", 100, { checkedAt: "2026-08-06T00:00:00.000Z" }),
        line("todo", "expense", 50),
      ],
      [],
      filters({ checked: "unchecked" }),
    );

    expect(sections[0]?.items.map((item) => item.line.id)).toEqual(["todo"]);
  });

  it("finds a line through a transaction booked against it", () => {
    const lines = [
      line("courses", "expense", 600),
      line("loyer", "expense", 1650),
    ];
    const transactions = [
      transaction("t1", 42, { budgetLineId: "courses", name: "Migros" }),
    ];

    const sections = detailsSections(
      lines,
      transactions,
      filters({ search: "migros" }),
    );

    expect(sections[0]?.items.map((item) => item.line.id)).toEqual(["courses"]);
  });

  // The user types what they see, grouping separator included.
  it("matches an amount whatever the separators", () => {
    const lines = [line("loyer", "expense", 1650)];

    for (const search of ["1650", "1’650", "1 650", "1650,00"]) {
      const sections = detailsSections(lines, [], filters({ search }));
      expect(sections[0]?.items).toHaveLength(1);
    }
  });

  it("matches nothing on a search with no digit and no name", () => {
    const sections = detailsSections(
      [line("loyer", "expense", 1650)],
      [],
      filters({ search: "  " }),
    );

    expect(sections).toEqual([]);
  });
});

describe("line amounts", () => {
  it("prints the planned amount of an untouched expense, with no subtitle", () => {
    const item = firstItem([line("loyer", "expense", 1650)], []);

    expect(item?.shownAmount).toBe(1650);
    expect(item?.consumed).toBeNull();
  });

  it("says what is left of a partly spent expense", () => {
    const item = firstItem(
      [line("courses", "expense", 600)],
      [transaction("t1", 412, { budgetLineId: "courses" })],
    );

    expect(item?.shownAmount).toBe(600);
    expect(item?.consumed).toEqual({ kind: "remaining", amount: 188 });
  });

  it("prints what was spent, and the overshoot, on an overrun", () => {
    const item = firstItem(
      [line("courses", "expense", 600)],
      [transaction("t1", 700, { budgetLineId: "courses" })],
    );

    expect(item?.shownAmount).toBe(700);
    expect(item?.consumed).toEqual({ kind: "overrun", amount: 100 });
    expect(item?.isOverBudget).toBe(true);
  });

  it("has no consumption subtitle on an income", () => {
    const item = firstItem(
      [line("salaire", "income", 4500)],
      [transaction("t1", 3000, { budgetLineId: "salaire", kind: "income" })],
    );

    expect(item?.shownAmount).toBe(4500);
    expect(item?.consumed).toBeNull();
    expect(item?.isOverBudget).toBe(false);
  });
});

describe("over filter", () => {
  const lines = [
    line("courses", "expense", 100),
    line("loyer", "expense", 1000),
    line("salaire", "income", 100),
  ];
  const transactions = [
    transaction("t1", 130, { budgetLineId: "courses" }),
    transaction("t2", 500, { budgetLineId: "salaire", kind: "income" }),
    transaction("free", 40),
  ];

  it("keeps the expenses that went past their plan, and no loose movement", () => {
    const filter = filters({ checked: "over" });

    expect(
      detailsSections(lines, transactions, filter).flatMap((section) =>
        section.items.map((item) => item.line.id),
      ),
    ).toEqual(["courses"]);
    expect(freeTransactions(transactions, filter)).toEqual([]);
  });

  it("counts each state chip against the kind in force", () => {
    expect(checkedCounts(lines, transactions, "all")).toEqual({
      unchecked: 3,
      all: 3,
      over: 1,
    });
    expect(checkedCounts(lines, transactions, "income").over).toBe(0);
  });
});

describe("freeTransactions", () => {
  it("keeps only the ones attached to no envelope, newest first", () => {
    const transactions = [
      transaction("older", 10, { transactionDate: "2026-08-01T00:00:00.000Z" }),
      transaction("allocated", 20, { budgetLineId: "courses" }),
      transaction("newer", 30, { transactionDate: "2026-08-09T00:00:00.000Z" }),
    ];

    expect(
      freeTransactions(transactions, filters()).map((row) => row.id),
    ).toEqual(["newer", "older"]);
  });

  it("follows the kind filter, so a nature's section shows only its own", () => {
    const transactions = [
      transaction("coffee", 6.5),
      transaction("gift", 40, { kind: "income" }),
    ];

    expect(
      freeTransactions(transactions, filters({ kind: "income" })).map(
        (row) => row.id,
      ),
    ).toEqual(["gift"]);
  });
});

describe("overrunTotal", () => {
  it("sums what each overrun envelope went past, and nothing else", () => {
    const lines = [
      line("courses", "expense", 600),
      line("sorties", "expense", 200),
      line("transport", "expense", 120),
    ];
    const transactions = [
      transaction("a", 664.2, { budgetLineId: "courses" }),
      transaction("b", 238, { budgetLineId: "sorties" }),
      transaction("c", 32, { budgetLineId: "transport" }),
    ];

    expect(overrunTotal(lines, transactions)).toBeCloseTo(102.2);
  });

  it("is zero when no envelope overran", () => {
    expect(overrunTotal([line("loyer", "expense", 1850)], [])).toBe(0);
  });
});

describe("sectionTotals", () => {
  it("gives each section the total the boards print beside its title", () => {
    expect(
      sectionTotals({
        totalIncome: 6200,
        totalExpenses: 5182.8,
        totalSavings: 1088,
        available: 6540,
        endingBalance: 1357.2,
        remaining: 1357.2,
        rollover: 340,
      }),
    ).toEqual({ income: 6540, saving: 1088, expense: 4094.8 });
  });
});

describe("pointedAllocatedTransactions", () => {
  const checkedAt = "2026-08-06T00:00:00.000Z";
  const lines = [
    line("courses", "expense", 400, { name: "Courses" }),
    line("loyer", "expense", 1500, { checkedAt }),
  ];
  const transactions = [
    transaction("visible", 50, { budgetLineId: "courses", checkedAt }),
    transaction("unpointed", 20, { budgetLineId: "courses" }),
    transaction("covered", 1500, { budgetLineId: "loyer", checkedAt }),
    transaction("free", 10, { checkedAt }),
  ];
  const ids = (overrides: Partial<DetailsFilters>) =>
    pointedAllocatedTransactions(lines, transactions, filters(overrides)).map(
      (item) => item.transaction.id,
    );

  it("surfaces pointed operations of envelopes still to point, with their envelope", () => {
    expect(
      pointedAllocatedTransactions(
        lines,
        transactions,
        filters({ checked: "checked" }),
      ),
    ).toEqual([{ transaction: transactions[0], envelopeName: "Courses" }]);
  });

  it("stays empty outside the Pointé filter", () => {
    expect(ids({ checked: "all" })).toEqual([]);
    expect(ids({ checked: "unchecked" })).toEqual([]);
  });

  it("follows the kind filter and searches the envelope name too", () => {
    expect(ids({ checked: "checked", kind: "income" })).toEqual([]);
    expect(ids({ checked: "checked", search: "courses" })).toEqual(["visible"]);
    expect(ids({ checked: "checked", search: "loyer" })).toEqual([]);
  });
});

describe("separatedSections (PUL-389 CA11, CA14)", () => {
  const dupont = (
    lines: BudgetLine[],
    transactions: Transaction[] = [],
  ): SeparatedAccountMovements => ({
    accountId: "dupont",
    accountName: "Chantier Dupont",
    budgetLines: lines,
    transactions,
  });

  it("CA11 totals entries and exits of the account, planned amounts included", () => {
    const [view] = separatedSections(
      [
        dupont([
          line("virement", "income", 20_000),
          line("carreleur", "expense", 3000),
        ]),
      ],
      filters(),
    );

    expect(view).toMatchObject({
      accountName: "Chantier Dupont",
      income: 20_000,
      expenses: 3000,
    });
    expect(view?.sections.map((section) => section.kind)).toEqual([
      "income",
      "expense",
    ]);
  });

  it("CA14 filters and searches inside a section but keeps its full totals, and drops it when empty", () => {
    const account = dupont([
      line("virement", "income", 20_000),
      line("carreleur", "expense", 3000),
    ]);

    const [income] = separatedSections([account], filters({ kind: "income" }));
    expect(income?.sections.map((section) => section.kind)).toEqual(["income"]);
    expect(income).toMatchObject({ income: 20_000, expenses: 3000 });
    expect(separatedSections([account], filters({ search: "zzz" }))).toEqual(
      [],
    );
  });
});
