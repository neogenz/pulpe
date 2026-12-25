import { readFileSync } from "@/core/testing/source-files";
import { i18n, translate } from "./i18n";

describe("phase 7 budget action localization", () => {
  it.each([
    ["fr", "Couvrir avec mon épargne", "Sélectionne au moins un mois"],
    ["en", "Cover with my savings", "Select at least one month"],
    ["de", "Mit meinen Ersparnissen decken", "Wähle mindestens einen Monat"],
    ["it", "Copri con i miei risparmi", "Seleziona almeno un mese"],
  ])(
    "resolves action copy from the live %s catalog",
    (locale, card, problem) => {
      i18n.locale = locale;
      expect(translate("budgets.actions.withdrawal.cover")).toBe(card);
      expect(
        translate("budgets.actions.spread.problem.min", { count: 1 }),
      ).toBe(problem);
    },
  );

  it("keeps scheduled withdrawal kind and recurrence locked", () => {
    const sheet = readFileSync(
      "src/features/budget-details/components/budget-line-sheet.tsx",
      "utf8",
    );
    expect(sheet.match(/disabled:\s+isPlannedWithdrawal/g)).toHaveLength(3);
  });
});
