const { readFileSync } = jest.requireActual<{
  readFileSync(path: string, encoding: "utf8"): string;
}>("node:fs");

describe("phase 4 budget localization", () => {
  it("keeps dates, errors, and accessibility at the presentation boundary", () => {
    const list = readFileSync(
      "src/app/(main)/(tabs)/(budgets)/budgets.tsx",
      "utf8",
    );
    const create = readFileSync("src/app/(main)/budget/create.tsx", "utf8");

    expect(list).toContain("formatMonthName(month, year, locale)");
    expect(list).toContain('t("budgets.list.createAccessibility")');
    expect(list).toContain(
      "(budgets.isError && budgets.data === undefined) ||",
    );
    expect(list).toContain("settings.data === undefined ||");
    expect(list).toMatch(
      /Promise\.all\(\[\s*invalidateUserSettings\(\),\s*invalidateBudgetData\(\),?\s*\]\)/,
    );
    expect(create).toContain(
      "formatMonthLabel(candidate.month, candidate.year, locale)",
    );
    expect(create).toContain('t("budgets.create.error")');
    expect(create).toContain(
      "(budgets.isError && budgets.data === undefined) ||",
    );
    expect(`${list}\n${create}`).not.toMatch(
      /Aucun budget pour l'instant|Nouveau budget|Le budget n&apos;a pas pu/,
    );
  });
});
