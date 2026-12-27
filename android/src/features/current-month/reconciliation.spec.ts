import {
  buildAdjustmentPayload,
  joinDisjunctive,
  plain,
} from "./reconciliation";

// Parsing, verdict and comparison are shared with the web: their cases live in
// `account-reconciliation.spec.ts` and `account-comparison.spec.ts` of `shared/src/calculators/`.

describe("buildAdjustmentPayload", () => {
  it("writes one checked, free entry on the active budget, and no account: the server picks the default one (CA10)", () => {
    const now = new Date("2026-10-02T09:30:00.000Z");

    expect(
      buildAdjustmentPayload({
        budgetId: "budget-1",
        name: "  Ajustement ",
        adjustment: { kind: "expense", amount: 170.3 },
        now,
      }),
    ).toStrictEqual({
      budgetId: "budget-1",
      name: "Ajustement",
      amount: 170.3,
      kind: "expense",
      transactionDate: "2026-10-02T09:30:00.000Z",
      checkedAt: "2026-10-02T09:30:00.000Z",
    });
  });
});

describe("plain", () => {
  it("shows a sample's centimes only when it has some, in the currency's separators", () => {
    expect(plain(890, "CHF")).toBe("890");
    expect(plain(3.8, "CHF")).toBe("3.80");
    expect(plain(3.8, "EUR")).toBe("3,80");
  });
});

describe("joinDisjunctive", () => {
  it.each([
    [["A"], "fr", "A"],
    [["A", "B"], "fr-CH", "A ou B"],
    [["A", "B", "C"], "fr", "A, B ou C"],
    [["A", "B", "C"], "en", "A, B, or C"],
    [["A", "B"], "en-US", "A or B"],
    [["A", "B", "C"], "de-CH", "A, B oder C"],
    [["A", "B"], "it", "A o B"],
  ])("writes %j in %s as %s", (names, locale, expected) => {
    expect(joinDisjunctive(names, locale)).toBe(expected);
  });
});
