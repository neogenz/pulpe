import {
  budgetLineCreateSchema,
  budgetLineUpdateSchema,
  type BudgetLine,
} from "pulpe-shared";

import {
  COMPTE_COMMUN,
  DUPONT,
  LIVRET,
} from "@/core/testing/net-worth-accounts";

import {
  budgetLineDraftFrom,
  budgetLineDraftHint,
  buildBudgetLineCreate,
  buildBudgetLineUpdate,
  emptyBudgetLineDraft,
  isBudgetLineDraftSubmittable,
} from "./budget-line-draft";

const BUDGET_ID = "3f1a9c2e-5b6d-4f8a-9c1e-2d3b4a5c6d7e";

function line(overrides: Partial<BudgetLine> = {}): BudgetLine {
  return {
    id: "9a8b7c6d-5e4f-4a3b-8c9d-0e1f2a3b4c5d",
    budgetId: BUDGET_ID,
    templateLineId: null,
    savingsGoalId: null,
    assetId: null,
    name: "Loyer",
    amount: 1650,
    kind: "expense",
    recurrence: "fixed",
    isManuallyAdjusted: false,
    checkedAt: null,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("buildBudgetLineCreate", () => {
  it("produces a payload the shared schema accepts", () => {
    const payload = buildBudgetLineCreate(
      {
        name: "  Courses  ",
        amount: 600,
        kind: "expense",
        recurrence: "fixed",
        assetId: null,
      },
      BUDGET_ID,
    );

    expect(payload.name).toBe("Courses");
    expect(budgetLineCreateSchema.safeParse(payload).success).toBe(true);
    expect(payload).not.toHaveProperty("assetId");
  });

  it("CA13 carries the counterpart once chosen", () => {
    const payload = buildBudgetLineCreate(
      {
        ...emptyBudgetLineDraft(),
        name: "Ma part",
        amount: 1500,
        assetId: COMPTE_COMMUN,
      },
      BUDGET_ID,
    );

    expect(payload.assetId).toBe(COMPTE_COMMUN);
    expect(budgetLineCreateSchema.safeParse(payload).success).toBe(true);
  });

  it("refuses to build without a positive amount", () => {
    expect(() =>
      buildBudgetLineCreate(emptyBudgetLineDraft(), BUDGET_ID),
    ).toThrow();
  });
});

describe("buildBudgetLineUpdate", () => {
  // Sending untouched fields back would overwrite another device's edit with
  // whatever happened to be on this screen.
  it("carries only what changed", () => {
    const existing = line();
    const payload = buildBudgetLineUpdate(
      { ...budgetLineDraftFrom(existing), amount: 1700 },
      existing,
    );

    expect(payload).toEqual({ id: existing.id, amount: 1700 });
    expect(budgetLineUpdateSchema.safeParse(payload).success).toBe(true);
  });

  it("carries nothing but the id when nothing moved", () => {
    const existing = line();

    expect(
      buildBudgetLineUpdate(budgetLineDraftFrom(existing), existing),
    ).toEqual({ id: existing.id });
  });

  // The flag means "typed over what the template said", so it only applies to
  // a line that came from one.
  it("marks a template line as manually adjusted once its amount changes", () => {
    const existing = line({ templateLineId: BUDGET_ID });
    const payload = buildBudgetLineUpdate(
      { ...budgetLineDraftFrom(existing), amount: 1700 },
      existing,
    );

    expect(payload.isManuallyAdjusted).toBe(true);
  });

  it("leaves a hand-typed line alone", () => {
    const existing = line();
    const payload = buildBudgetLineUpdate(
      { ...budgetLineDraftFrom(existing), amount: 1700 },
      existing,
    );

    expect(payload.isManuallyAdjusted).toBeUndefined();
  });

  it("keeps an adjusted line adjusted when only its name changes", () => {
    // The shared schema fills a missing flag with `false`: left out, a rename
    // lifted the shield on an amount typed by hand.
    const existing = line({
      templateLineId: BUDGET_ID,
      isManuallyAdjusted: true,
    });
    const payload = buildBudgetLineUpdate(
      { ...budgetLineDraftFrom(existing), name: "Loyer appartement" },
      existing,
    );

    expect(budgetLineUpdateSchema.parse(payload).isManuallyAdjusted).toBe(true);
  });
});

describe("buildBudgetLineUpdate counterpart (CA9, CA13, CA14)", () => {
  const paid = line({ assetId: COMPTE_COMMUN });

  it("CA14 sends no counterpart for an amount alone", () => {
    const payload = buildBudgetLineUpdate(
      { ...budgetLineDraftFrom(paid), amount: 1700 },
      paid,
    );

    expect(payload).toEqual({ id: paid.id, amount: 1700 });
  });

  it("CA9 states the kept counterpart when the nature changes", () => {
    const payload = buildBudgetLineUpdate(
      { ...budgetLineDraftFrom(paid), kind: "saving" },
      paid,
    );

    expect(payload).toEqual({
      id: paid.id,
      kind: "saving",
      assetId: COMPTE_COMMUN,
    });
    expect(budgetLineUpdateSchema.safeParse(payload).success).toBe(true);
  });

  it("CA9 states the clearing when the nature changes and the link goes", () => {
    const saving = line({ kind: "saving", assetId: LIVRET });
    const payload = buildBudgetLineUpdate(
      { ...budgetLineDraftFrom(saving), kind: "income", assetId: null },
      saving,
    );

    expect(payload).toEqual({ id: saving.id, kind: "income", assetId: null });
  });

  it("sends a counterpart moved by hand", () => {
    const payload = buildBudgetLineUpdate(
      { ...budgetLineDraftFrom(paid), assetId: null },
      paid,
    );

    expect(payload).toEqual({ id: paid.id, assetId: null });
  });

  it("CA13 never sends the origin of a Revenu that stays one", () => {
    const income = line({ kind: "income", assetId: DUPONT });
    const payload = buildBudgetLineUpdate(
      { ...budgetLineDraftFrom(income), amount: 100, assetId: null },
      income,
    );

    expect(payload).toEqual({ id: income.id, amount: 100 });
  });
});

describe("budgetLineDraftHint", () => {
  it("asks for the amount first", () => {
    expect(budgetLineDraftHint(emptyBudgetLineDraft())).toBe("amount");
  });

  it("then asks for the name", () => {
    expect(budgetLineDraftHint({ ...emptyBudgetLineDraft(), amount: 10 })).toBe(
      "name",
    );
  });

  it("says nothing once the draft can be sent", () => {
    const draft = { ...emptyBudgetLineDraft(), amount: 10, name: "Courses" };

    expect(budgetLineDraftHint(draft)).toBeNull();
    expect(isBudgetLineDraftSubmittable(draft)).toBe(true);
  });
});
