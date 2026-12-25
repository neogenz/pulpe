import { readFileSync, sourceFiles } from "@/core/testing/source-files";

import {
  formatAmount,
  formatCurrency,
  formatSignedAmount,
  formatSignedCurrency,
} from "./amount-format";
import {
  toggleAmountVisibility,
  useAmountVisibility,
} from "./amount-visibility";

const MASK = "•••";

afterEach(() => {
  useAmountVisibility.setState({ areAmountsHidden: false });
});

describe("amount formatting", () => {
  it("writes a true minus, not a hyphen", () => {
    expect(formatAmount(-1234.5, "CHF")).toBe("\u22121’234.50");
    expect(formatAmount(-80, "EUR")).toBe("\u221280");
  });

  it("should group Swiss thousands with a typographic apostrophe", () => {
    expect(formatCurrency(1234.5, "CHF")).toBe("1’234.50 CHF");
  });

  it("should show no centimes or both, never one", () => {
    expect(formatCurrency(50, "CHF")).toBe("50 CHF");
    expect(formatCurrency(50.5, "CHF")).toBe("50.50 CHF");
    expect(formatAmount(1960, "CHF")).toBe("1’960");
    expect(formatAmount(1960.5, "CHF")).toBe("1’960.50");
    expect(formatAmount(4414.34, "CHF")).toBe("4’414.34");
    expect(formatSignedCurrency(1960, "CHF")).toBe("+1’960 CHF");
    expect(formatSignedCurrency(1960.5, "CHF")).toBe("+1’960.50 CHF");
    expect(formatSignedCurrency(-0.05, "CHF")).toBe("−0.05 CHF");
  });

  /**
   * A total rounded to the unit hid real centimes: 3’675.02 printed 3’675, a
   * carry-over of 0.30 printed `+0`, a hero announcing a sign and then nothing
   * to put after it.
   */
  it("should never round a total to the unit", () => {
    expect(formatCurrency(3675.02, "CHF")).toBe("3’675.02 CHF");
    expect(formatAmount(0.4, "CHF")).toBe("0.40");
    expect(formatSignedCurrency(0.3, "CHF")).toBe("+0.30 CHF");
    expect(formatSignedCurrency(-0.4, "CHF")).toBe("−0.40 CHF");
  });

  it("should decide the centimes at the centime, not on a float residue", () => {
    expect(formatCurrency(112.229999, "CHF")).toBe("112.23 CHF");
    expect(formatCurrency(50.001, "CHF")).toBe("50 CHF");
    expect(formatCurrency(0.1 + 0.2, "CHF")).toBe("0.30 CHF");
  });

  it("should keep each currency's own separators", () => {
    expect(formatCurrency(1960.5, "EUR")).toMatch(/^1\s960,50 €$/);
    expect(formatCurrency(1960, "EUR")).toMatch(/^1\s960 €$/);
  });

  it("should never print a sign before a zero", () => {
    expect(formatCurrency(0.3 - 0.1 - 0.2, "CHF")).toBe("0 CHF");
    expect(formatCurrency(-0.004, "CHF")).toBe("0 CHF");
    expect(formatCurrency(-0.4, "CHF")).toBe("−0.40 CHF");
    expect(formatCurrency(-0.005, "CHF")).toBe("−0.01 CHF");
    expect(formatSignedCurrency(0.3 - 0.2 - 0.1 + 1e-16, "CHF")).toBe("0 CHF");
    expect(formatSignedCurrency(0.001, "CHF")).toBe("0 CHF");
    expect(formatSignedCurrency(1e-17, "CHF")).toBe("0 CHF");
  });

  it("should sign only what went up", () => {
    expect(formatSignedCurrency(120, "CHF")).toBe("+120 CHF");
    expect(formatSignedCurrency(-120, "CHF")).toBe("−120 CHF");
  });

  it("should sign a bare amount the same way", () => {
    expect(formatSignedAmount(6200, "CHF")).toBe("+6’200");
    expect(formatSignedAmount(0.4, "CHF")).toBe("+0.40");
    expect(formatSignedAmount(-4197.5, "CHF")).toBe("−4’197.50");
    expect(formatSignedAmount(0, "CHF")).toBe("0");
    expect(formatSignedAmount(0.004, "CHF")).toBe("0");
    expect(formatSignedAmount(-0.004, "CHF")).toBe("0");
  });

  it("should mask every shape once amounts are hidden", () => {
    // Every one, because one that forgot would be the only figure on screen.
    toggleAmountVisibility();

    expect(formatCurrency(1234.5, "CHF")).toBe(MASK);
    expect(formatAmount(1234.5, "CHF")).toBe(MASK);
    expect(formatSignedCurrency(1234.5, "CHF")).toBe(MASK);
    expect(formatSignedAmount(1234.5, "CHF")).toBe(MASK);
    expect(formatSignedAmount(-1234.5, "CHF")).toBe(MASK);
  });

  it("should come back unmasked", () => {
    toggleAmountVisibility();
    toggleAmountVisibility();

    expect(formatCurrency(120, "CHF")).toBe("120 CHF");
  });
});

/**
 * `getCurrencyFormatter` is the shared web formatter, and on CHF it groups with
 * an ASCII quote where every Pulpe screen groups with the typographic one — so
 * a screen reaching for it prints `3'500.00` beside another printing
 * `3’500.00`. The onboarding flow did exactly that, on five files, until this.
 * It also formats around the mask above, which is the worse half.
 */
describe("the amount formatters", () => {
  it("should be the only ones the app formats money with", () => {
    const bypassing = sourceFiles("src")
      .filter((path) => !path.endsWith("amount-format.ts"))
      .filter((path) =>
        readFileSync(path, "utf8").includes("getCurrencyFormatter"),
      );

    expect(bypassing).toEqual([]);
  });
});
