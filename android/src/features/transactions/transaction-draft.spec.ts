import {
  transactionCreateSchema,
  transactionUpdateSchema,
  type Transaction,
} from "pulpe-shared";

import { convertMovementAmount } from "./movement-conversion";
import {
  buildTransactionPayload,
  buildTransactionRestore,
  buildTransactionUpdate,
  defaultOperationDay,
  draftHint,
  isDraftSubmittable,
  transactionDraftFrom,
  type TransactionDraft,
} from "./transaction-draft";

const NOW = new Date(2026, 7, 11, 14, 30, 5, 250);

function draft(overrides: Partial<TransactionDraft> = {}): TransactionDraft {
  return {
    budgetId: "3f1c1c6e-1f4e-4c0a-9f2e-2b7c8d9e0a11",
    name: "  Courses  ",
    amount: 42.5,
    kind: "expense",
    day: new Date(2026, 7, 9),
    isChecked: true,
    tagIds: [],
    sourceSavingsGoalId: null,
    assetId: null,
    ...overrides,
  };
}

describe("buildTransactionPayload", () => {
  it("produces a payload the shared create schema accepts", () => {
    const payload = buildTransactionPayload(draft(), NOW);

    expect(transactionCreateSchema.safeParse(payload).success).toBe(true);
  });

  it("trims the description", () => {
    expect(buildTransactionPayload(draft(), NOW).name).toBe("Courses");
  });

  it("keeps the chosen day and takes the current clock", () => {
    const payload = buildTransactionPayload(draft(), NOW);
    const date = new Date(payload.transactionDate as string);

    expect(date.getDate()).toBe(9);
    expect(date.getHours()).toBe(14);
    expect(date.getMinutes()).toBe(30);
  });

  it("stamps the pointing at entry time, not at the chosen day", () => {
    const payload = buildTransactionPayload(draft(), NOW);

    expect(payload.checkedAt).toBe(NOW.toISOString());
  });

  it("leaves the transaction unpointed when the toggle is off", () => {
    const payload = buildTransactionPayload(draft({ isChecked: false }), NOW);

    expect(payload.checkedAt).toBeNull();
  });

  // An empty array would state "no tags" where the user simply never chose any.
  it("omits the tag list rather than sending an empty one", () => {
    const payload = buildTransactionPayload(draft(), NOW);

    expect("tagIds" in payload).toBe(false);
  });

  it("sends the tags that were chosen", () => {
    const tagIds = ["7b6b1a3e-0f4d-4c11-9a2b-3c4d5e6f7a80"];
    const payload = buildTransactionPayload(draft({ tagIds }), NOW);

    expect(payload.tagIds).toEqual(tagIds);
    expect(transactionCreateSchema.safeParse(payload).success).toBe(true);
  });

  it("declares the goal an income was taken out of", () => {
    const goalId = "9d8e7f6a-5b4c-4d3e-8f9a-0b1c2d3e4f5a";
    const payload = buildTransactionPayload(
      draft({ kind: "income", sourceSavingsGoalId: goalId }),
      NOW,
    );

    expect(payload.sourceSavingsGoalId).toBe(goalId);
    expect(transactionCreateSchema.safeParse(payload).success).toBe(true);
  });

  // The schema takes an origin on an income and nothing else, so a stale
  // choice left behind by a change of type must not travel with it.
  it("drops an origin a spend could not carry", () => {
    const payload = buildTransactionPayload(
      draft({
        kind: "expense",
        sourceSavingsGoalId: "9d8e7f6a-5b4c-4d3e-8f9a-0b1c2d3e4f5a",
      }),
      NOW,
    );

    expect("sourceSavingsGoalId" in payload).toBe(false);
    expect(transactionCreateSchema.safeParse(payload).success).toBe(true);
  });

  it("refuses an amount the form should never have submitted", () => {
    expect(() => buildTransactionPayload(draft({ amount: 0 }), NOW)).toThrow();
  });

  it("sends assetId on non-income creation and omits it on income creation", () => {
    const assetId = "9d8e7f6a-5b4c-4d3e-8f9a-0b1c2d3e4f5b";
    expect(
      buildTransactionPayload(draft({ kind: "saving", assetId }), NOW).assetId,
    ).toBe(assetId);
    expect(
      "assetId" in
        buildTransactionPayload(draft({ kind: "income", assetId }), NOW),
    ).toBe(false);
  });
});

describe("isDraftSubmittable", () => {
  it("accepts a filled draft", () => {
    expect(isDraftSubmittable(draft())).toBe(true);
  });

  it("refuses a blank description", () => {
    expect(isDraftSubmittable(draft({ name: "   " }))).toBe(false);
  });

  it("refuses a missing amount", () => {
    expect(isDraftSubmittable(draft({ amount: null }))).toBe(false);
  });
});

describe("draftHint", () => {
  it("asks for the amount first", () => {
    expect(draftHint(draft({ amount: null, name: "" }))).toBe("amount");
  });

  it("asks for the description once the amount is there", () => {
    expect(draftHint(draft({ name: "" }))).toBe("description");
  });

  it("says nothing about a complete draft", () => {
    expect(draftHint(draft())).toBeNull();
  });

  it("stops an amount the server would refuse before it is sent", () => {
    expect(draftHint(draft({ amount: 1_000_000 }))).toBeNull();
    expect(draftHint(draft({ amount: 1_000_000.01 }))).toBe("amountTooLarge");
    expect(isDraftSubmittable(draft({ amount: 1_000_000.01 }))).toBe(false);
  });
});

function transaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "5c2d3e4f-6a7b-4c8d-9e0f-1a2b3c4d5e6f",
    budgetId: "3f1c1c6e-1f4e-4c0a-9f2e-2b7c8d9e0a11",
    budgetLineId: null,
    name: "Courses",
    amount: 42.5,
    kind: "expense",
    transactionDate: "2026-08-09T14:30:05.250Z",
    tagIds: [],
    createdAt: "2026-08-09T14:30:05.250Z",
    updatedAt: "2026-08-09T14:30:05.250Z",
    checkedAt: "2026-08-09T14:30:05.250Z",
    ...overrides,
  };
}

describe("buildTransactionUpdate on a movement typed in another currency", () => {
  const foreignRow = () =>
    transaction({
      amount: 450,
      originalAmount: 500,
      originalCurrency: "EUR",
      targetCurrency: "CHF",
      exchangeRate: 0.9,
    });
  const leg = { amount: 500, currency: "EUR" as const };
  const conversion = convertMovementAmount(600, "EUR", "CHF", 0.95);

  it("leaves the booked amount and its rate alone when only the name moved", () => {
    const existing = foreignRow();
    const payload = buildTransactionUpdate(
      { ...transactionDraftFrom(existing), amount: 500, name: "Hôtel" },
      existing,
      { leg, conversion: null },
    );

    expect(payload).toEqual({ name: "Hôtel" });
  });

  it("sends the new booked amount with its foreign leg when the typed figure moved", () => {
    const existing = foreignRow();
    const payload = buildTransactionUpdate(
      { ...transactionDraftFrom(existing), amount: 600 },
      existing,
      { leg, conversion },
    );

    expect(payload).toEqual({
      amount: 570,
      originalAmount: 600,
      originalCurrency: "EUR",
      targetCurrency: "CHF",
      exchangeRate: 0.95,
    });
    expect(transactionUpdateSchema.safeParse(payload).success).toBe(true);
  });
});

describe("buildTransactionUpdate", () => {
  it("carries only what changed", () => {
    const existing = transaction();
    const payload = buildTransactionUpdate(
      { ...transactionDraftFrom(existing), amount: 51 },
      existing,
    );

    expect(payload).toEqual({ amount: 51 });
    expect(transactionUpdateSchema.safeParse(payload).success).toBe(true);
  });

  // Rebuilding the day from the stored instant must land back on that instant,
  // or every save would silently move the operation's time.
  it("carries nothing when the form was only opened", () => {
    const existing = transaction();

    expect(
      buildTransactionUpdate(transactionDraftFrom(existing), existing),
    ).toEqual({});
  });

  it("keeps the original clock when only the day moved", () => {
    const existing = transaction();
    const stored = new Date(existing.transactionDate);
    const payload = buildTransactionUpdate(
      { ...transactionDraftFrom(existing), day: new Date(2026, 7, 12) },
      existing,
    );
    const moved = new Date(payload.transactionDate as string);

    expect(moved.getDate()).toBe(12);
    expect(moved.getHours()).toBe(stored.getHours());
    expect(moved.getMinutes()).toBe(stored.getMinutes());
  });

  it("ignores the order tags were picked in", () => {
    const tagIds = [
      "7b6b1a3e-0f4d-4c11-9a2b-3c4d5e6f7a80",
      "8c7c2b4f-1e5d-4d22-8b3c-4d5e6f7a8b91",
    ];
    const existing = transaction({ tagIds });
    const payload = buildTransactionUpdate(
      { ...transactionDraftFrom(existing), tagIds: [...tagIds].reverse() },
      existing,
    );

    expect("tagIds" in payload).toBe(false);
  });

  it("sends the whole list when a tag was removed", () => {
    const existing = transaction({
      tagIds: [
        "7b6b1a3e-0f4d-4c11-9a2b-3c4d5e6f7a80",
        "8c7c2b4f-1e5d-4d22-8b3c-4d5e6f7a8b91",
      ],
    });
    const payload = buildTransactionUpdate(
      { ...transactionDraftFrom(existing), tagIds: [] },
      existing,
    );

    expect(payload.tagIds).toEqual([]);
  });
});

describe("buildTransactionUpdate counterpart (PUL-396)", () => {
  const pillar = "6e5d4c3b-2a19-4f8e-9d7c-6b5a4f3e2d1c";
  const brokerage = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

  // The server clears a counterpart the PATCH does not mention when the kind
  // changes: Épargne → Dépense keeping « 3ème pilier » used to lose it.
  it("states the kept counterpart when the kind changes", () => {
    const existing = transaction({ kind: "saving", assetId: pillar });
    const payload = buildTransactionUpdate(
      { ...transactionDraftFrom(existing), kind: "expense" },
      existing,
    );

    expect(payload).toEqual({ kind: "expense", assetId: pillar });
    expect(transactionUpdateSchema.safeParse(payload).success).toBe(true);
  });

  it("states « no counterpart » when the kind changes without one", () => {
    const existing = transaction({ kind: "expense", assetId: null });
    const payload = buildTransactionUpdate(
      { ...transactionDraftFrom(existing), kind: "saving" },
      existing,
    );

    expect(payload).toEqual({ kind: "saving", assetId: null });
  });

  it("sends a counterpart set on an unlinked movement", () => {
    const existing = transaction({ kind: "saving", assetId: null });

    expect(
      buildTransactionUpdate(
        { ...transactionDraftFrom(existing), assetId: brokerage },
        existing,
      ),
    ).toEqual({ assetId: brokerage });
  });

  it("sends null when the counterpart is cleared", () => {
    const existing = transaction({ kind: "saving", assetId: pillar });

    expect(
      buildTransactionUpdate(
        { ...transactionDraftFrom(existing), assetId: null },
        existing,
      ),
    ).toEqual({ assetId: null });
  });

  it("leaves an unchanged counterpart out when the kind stays", () => {
    const existing = transaction({ kind: "saving", assetId: pillar });

    expect(
      buildTransactionUpdate(
        { ...transactionDraftFrom(existing), name: "Versement" },
        existing,
      ),
    ).toEqual({ name: "Versement" });
  });

  it("never states a counterpart on an allocated movement or a goal withdrawal", () => {
    const allocated = transaction({
      kind: "saving",
      budgetLineId: "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d",
    });
    const withdrawal = transaction({
      kind: "income",
      sourceSavingsGoalId: "9d8e7f6a-5b4c-4d3e-8f9a-0b1c2d3e4f5a",
    });

    expect(
      buildTransactionUpdate(
        { ...transactionDraftFrom(allocated), kind: "expense" },
        allocated,
      ),
    ).toEqual({ kind: "expense" });
    expect(
      buildTransactionUpdate(
        { ...transactionDraftFrom(withdrawal), assetId: pillar },
        withdrawal,
      ),
    ).toEqual({});
  });
});

describe("buildTransactionRestore", () => {
  it("puts back the same row, id included", () => {
    const deleted = transaction({
      budgetLineId: "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d",
      tagIds: ["7b6b1a3e-0f4d-4c11-9a2b-3c4d5e6f7a80"],
    });
    const payload = buildTransactionRestore(deleted, false);

    expect(payload.id).toBe(deleted.id);
    expect(payload.budgetLineId).toBe(deleted.budgetLineId);
    expect(payload.checkedAt).toBe(deleted.checkedAt);
    expect(payload.tagIds).toEqual(deleted.tagIds);
    expect(transactionCreateSchema.safeParse(payload).success).toBe(true);
  });

  // The create schema takes a source only on a free income — which is the only
  // shape that can carry one in the first place.
  it("keeps the savings origin of a withdrawal", () => {
    const deleted = transaction({
      kind: "income",
      sourceSavingsGoalId: "9d8e7f6a-5b4c-4d3e-8f9a-0b1c2d3e4f5a",
      sourceSavingsGoalName: "Vacances",
    });
    const payload = buildTransactionRestore(deleted, false);

    expect(payload.sourceSavingsGoalId).toBe(deleted.sourceSavingsGoalId);
    expect(transactionCreateSchema.safeParse(payload).success).toBe(true);
  });

  // A realised planned withdrawal carries both ids. Sending them together is a
  // second declaration of origin, and the schema rejects the whole payload —
  // the undo used to be lost right here.
  it("leaves the origin to the server on an allocated withdrawal", () => {
    const deleted = transaction({
      kind: "income",
      budgetLineId: "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d",
      sourceSavingsGoalId: "9d8e7f6a-5b4c-4d3e-8f9a-0b1c2d3e4f5a",
      sourceSavingsGoalName: "Vacances",
    });

    const payload = buildTransactionRestore(deleted, false);

    expect(payload.budgetLineId).toBe(deleted.budgetLineId);
    expect("sourceSavingsGoalId" in payload).toBe(false);
    expect(transactionCreateSchema.safeParse(payload).success).toBe(true);
  });

  it("restores a free movement's account, « Aucun » included, once the field is offered", () => {
    expect(
      buildTransactionRestore(transaction({ accountId: null }), true),
    ).toHaveProperty("accountId", null);
    expect(
      buildTransactionRestore(transaction({ accountId: "acc-1" }), true),
    ).toHaveProperty("accountId", "acc-1");
  });

  it("states no account with the flag off (CA2)", () => {
    expect(
      buildTransactionRestore(transaction({ accountId: "acc-1" }), false),
    ).not.toHaveProperty("accountId");
  });

  it("omits what the create schema will not take as null", () => {
    const payload = buildTransactionRestore(transaction(), false);

    expect("budgetLineId" in payload).toBe(false);
    expect("sourceSavingsGoalId" in payload).toBe(false);
    expect("originalAmount" in payload).toBe(false);
  });
});

describe("defaultOperationDay", () => {
  // A budget paid on the 25th: 25 August to 24 September.
  const period = {
    startDate: new Date(2026, 7, 25),
    endDate: new Date(2026, 8, 24),
  };

  it("keeps today when the budget covers it", () => {
    const now = new Date(2026, 8, 24, 21, 15);
    expect(defaultOperationDay(now, period)).toBe(now);
  });

  it("moves to the budget's last day when today is past it", () => {
    // Added to September's budget in October: dated today, it fell outside
    // the month it was written into.
    expect(defaultOperationDay(new Date(2026, 9, 2), period)).toBe(
      period.endDate,
    );
  });

  it("moves to the budget's first day when it has not begun", () => {
    expect(defaultOperationDay(new Date(2026, 7, 10), period)).toBe(
      period.startDate,
    );
  });

  it("keeps today with no period to hold it to", () => {
    const now = new Date(2026, 9, 2);
    expect(defaultOperationDay(now, undefined)).toBe(now);
  });
});
