import {
  amountCharacters,
  exceedsCents,
  groupThousands,
  parseAmount,
  seedAmountText,
} from "./money";

describe("parseAmount", () => {
  it.each([
    ["1500", 1500],
    ["1500.50", 1500.5],
    // The French keyboard hands back a comma; the store only knows dots.
    ["1500,50", 1500.5],
    ["1 500", 1500],
    ["1'500", 1500],
    // Half-typed decimals read as the whole part rather than as nothing.
    ["12,", 12],
  ])("reads %s as %s", (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });

  it.each(["", "   ", "abc"])("reads %s as no amount", (input) => {
    expect(parseAmount(input)).toBeNull();
  });
});

describe("exceedsCents", () => {
  it.each(["12", "12.", "12,5", "12.50", "1'500,05"])(
    "lets %s through",
    (input) => {
      expect(exceedsCents(input)).toBe(false);
    },
  );

  it.each(["12.345", "12,505", "0.001"])("refuses %s", (input) => {
    expect(exceedsCents(input)).toBe(true);
  });
});

describe("seedAmountText", () => {
  it("leaves an unanswered field empty rather than showing a zero", () => {
    expect(seedAmountText(null)).toBe("");
  });

  it("seeds an existing amount so an edit starts from it", () => {
    expect(seedAmountText(1500)).toBe("1500");
  });

  it("seeds cents with both decimals, as the amount is written elsewhere", () => {
    expect(seedAmountText(1500.5)).toBe("1500.50");
    expect(seedAmountText(45.5)).toBe("45.50");
  });
});

describe("amountCharacters", () => {
  it("drops what a numeric pad could not have typed", () => {
    expect(amountCharacters("50Diner")).toBe("50");
    expect(amountCharacters("1'200.50")).toBe("1200.50");
    expect(amountCharacters("12,5")).toBe("12,5");
  });
});

describe("groupThousands", () => {
  it.each([
    ["", ""],
    ["999", "999"],
    ["1686.48", "1’686.48"],
    ["1234567", "1’234’567"],
    ["12000,", "12’000,"],
    [".5", ".5"],
  ])("writes %s as %s", (typed, shown) => {
    expect(groupThousands(typed)).toBe(shown);
  });
});
