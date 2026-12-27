import de from "./catalogs/de.json";
import en from "./catalogs/en.json";
import fr from "./catalogs/fr.json";
import italian from "./catalogs/it.json";
import { i18n, translate } from "./i18n";

const catalogs = { de, en, fr, it: italian };

function flattenCatalog(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") {
    if (prefix.length === 0)
      throw new Error("A catalog root must be an object");
    return { [prefix]: value };
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${prefix || "catalog"} must be an object or a string`);
  }

  return Object.entries(value).reduce<Record<string, string>>(
    (result, [key, child]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      Object.assign(result, flattenCatalog(child, path));
      return result;
    },
    {},
  );
}

afterAll(() => {
  i18n.locale = "fr";
});

describe("Android locale catalogs", () => {
  it.each(["fr", "en", "it"] as const)(
    "writes one form of apostrophe between two letters (%s)",
    (locale) => {
      const curly = Object.entries(flattenCatalog(catalogs[locale]))
        .filter(([, text]) => /\p{L}’\p{L}/u.test(text))
        .map(([key]) => key);

      expect(curly).toEqual([]);
    },
  );

  it("never print a long dash in a text of the app", () => {
    const dashed = Object.entries(catalogs).flatMap(([locale, catalog]) =>
      Object.entries(flattenCatalog(catalog))
        .filter(([, value]) => /[—–]/.test(value))
        .map(([key]) => `${locale}:${key}`),
    );

    expect(dashed).toEqual([]);
  });

  it("fill the same placeholders in every language", () => {
    const placeholders = (text = "") => text.match(/%\{\w+\}/g)?.sort() ?? [];
    const french = flattenCatalog(fr);
    const mismatched = Object.entries(catalogs).flatMap(([locale, catalog]) => {
      const texts = flattenCatalog(catalog);
      return Object.keys(french)
        .filter(
          (key) =>
            placeholders(texts[key]).join() !==
            placeholders(french[key]).join(),
        )
        .map((key) => `${locale}:${key}`);
    });

    expect(mismatched).toEqual([]);
  });

  it.each(["en", "de", "it"] as const)(
    "leave no French sentence in another language (%s)",
    (locale) => {
      const texts = flattenCatalog(catalogs[locale]);
      const untranslated = Object.entries(flattenCatalog(fr))
        .filter(([key, text]) => texts[key] === text)
        // One or two words are often the same: « Budget », « 10 tags maximum ».
        .filter(([, text]) => {
          const words = text.replace(/%\{\w+\}/g, "").match(/\p{Ll}{2,}/gu);
          return words !== null && words.length > 2;
        })
        .map(([key]) => key);

      expect(untranslated).toEqual([]);
    },
  );

  it("keep the same non-empty string keys in every language", () => {
    const french = flattenCatalog(fr);
    const expectedKeys = Object.keys(french).sort();

    for (const [locale, catalog] of Object.entries(catalogs)) {
      const entries = flattenCatalog(catalog);
      expect(Object.keys(entries).sort()).toEqual(expectedKeys);
      expect(
        Object.values(entries).every((value) => value.trim().length > 0),
      ).toBe(true);
      i18n.locale = locale;
      for (const key of expectedKeys) {
        const output = i18n.t(key);
        expect(typeof output).toBe("string");
        expect(output).not.toMatch(/^\[missing .+ translation\]$/);
      }
    }
  });
});

describe("plurals", () => {
  const generated = (created: number, skipped: number) =>
    translate("budgets.plan.result", {
      created: translate("budgets.plan.resultCreated", { count: created }),
      skipped: translate("budgets.plan.resultSkipped", { count: skipped }),
    });

  it.each([
    [
      "fr",
      "Créer 1 mois",
      "1 budget créé, 2 budgets existants ignorés",
      "2 budgets créés, 1 budget existant ignoré",
    ],
    [
      "en",
      "Create 1 month",
      "1 budget created, 2 existing budgets skipped",
      "2 budgets created, 1 existing budget skipped",
    ],
    [
      "de",
      "1 Monat erstellen",
      "1 Budget erstellt, 2 vorhandene Budgets übersprungen",
      "2 Budgets erstellt, 1 vorhandenes Budget übersprungen",
    ],
    [
      "it",
      "Crea 1 mese",
      "1 budget creato, 2 budget esistenti ignorati",
      "2 budget creati, 1 budget esistente ignorato",
    ],
  ])(
    "count what was created apart from what was skipped (%s)",
    (locale, oneMonth, oneCreated, oneSkipped) => {
      i18n.locale = locale;

      expect(translate("budgets.plan.submit", { count: 1 })).toBe(oneMonth);
      expect(generated(1, 2)).toBe(oneCreated);
      expect(generated(2, 1)).toBe(oneSkipped);
    },
  );

  it.each([
    ["fr", "pour 21 jours", "dans 22 jours"],
    ["en", "for 21 days", "in 22 days"],
    ["de", "für 21 Tage", "in 22 Tagen"],
    ["it", "per 21 giorni", "tra 22 giorni"],
  ])("write the days of the hand note (%s)", (locale, remaining, upcoming) => {
    i18n.locale = locale;

    expect(translate("budgets.detail.note.remaining", { count: 21 })).toBe(
      remaining,
    );
    expect(translate("budgets.detail.note.upcoming", { count: 22 })).toBe(
      upcoming,
    );
  });
});

it("elides the French month in the carry-over title and in nothing else", () => {
  i18n.locale = "fr";

  expect(
    translate("budgets.detail.rollover.titleElided", { month: "octobre" }),
  ).toBe("Report d'octobre");
  expect(
    translate("budgets.detail.rollover.title", { month: "novembre" }),
  ).toBe("Report de novembre");
});
