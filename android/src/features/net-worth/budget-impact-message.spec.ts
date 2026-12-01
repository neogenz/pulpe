import type { AssetBudgetImpact } from "pulpe-shared";

import { translateForLocale } from "@/core/i18n/i18n";

import { budgetImpactMessage } from "./budget-impact-message";

const t = (key: string, options?: Record<string, unknown>) =>
  translateForLocale("fr", key, options);

const november = { month: 11, year: 2026 };

function impact(overrides: Partial<AssetBudgetImpact>): AssetBudgetImpact {
  return {
    movementCount: 3,
    firstMonth: { month: 10, year: 2026 },
    lastMonth: november,
    currentMonth: november,
    available: { before: 11_000, after: 6_000 },
    ...overrides,
  };
}

function say(
  overrides: Partial<AssetBudgetImpact>,
  options: { leaving?: boolean; defaultAccountName?: string } = {},
) {
  return budgetImpactMessage(impact(overrides), {
    leaving: true,
    currency: "CHF",
    locale: "fr",
    t,
    ...options,
  });
}

describe("budgetImpactMessage, the cases the three apps share", () => {
  it("1. leaving, several months", () => {
    expect(say({})).toBe(
      "3 mouvements d'octobre à novembre quittent ton budget.\nTon disponible de novembre passe de 11’000 à 6’000.",
    );
  });

  it("2. returning, several months", () => {
    expect(
      say({ available: { before: 6_000, after: 11_000 } }, { leaving: false }),
    ).toBe(
      "3 mouvements d'octobre à novembre reviennent dans ton budget.\nTon disponible de novembre passe de 6’000 à 11’000.",
    );
  });

  it("3. one month", () => {
    const one = {
      movementCount: 1,
      firstMonth: november,
      available: { before: 11_000, after: 12_000 },
    };

    expect(say(one)).toBe(
      "1 mouvement de novembre quitte ton budget.\nTon disponible de novembre passe de 11’000 à 12’000.",
    );
    expect(say(one, { leaving: false })).toContain(
      "1 mouvement de novembre revient dans ton budget.",
    );
  });

  it("4. names the year of a month that is not the current year", () => {
    expect(
      say({ movementCount: 14, firstMonth: { month: 9, year: 2025 } }),
    ).toContain(
      "14 mouvements de septembre 2025 à novembre quittent ton budget.",
    );
  });

  it("5. says the figure does not move", () => {
    expect(say({ available: { before: 6_000, after: 6_000 } })).toContain(
      "Ton disponible de novembre ne change pas.",
    );
  });

  it("6. gives the count alone without a budget this month", () => {
    expect(say({ firstMonth: null, lastMonth: null, available: null })).toBe(
      "3 mouvements quittent ton budget.",
    );
  });

  it("7. ends with the default account sentence", () => {
    expect(say({}, { defaultAccountName: "Compte courant" })).toBe(
      "3 mouvements d'octobre à novembre quittent ton budget.\nTon disponible de novembre passe de 11’000 à 6’000.\nCompte courant ne sera plus ton compte par défaut.",
    );
  });

  it("8. elides the current month", () => {
    const april = { month: 4, year: 2026 };

    expect(
      say({
        movementCount: 2,
        firstMonth: april,
        lastMonth: april,
        currentMonth: april,
      }),
    ).toBe(
      "2 mouvements d'avril quittent ton budget.\nTon disponible d'avril passe de 11’000 à 6’000.",
    );
  });
});
