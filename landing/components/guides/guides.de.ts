import type { Guide } from "./guides";

export const DE_COMPARISON_SLUG = "beste-budget-app-schweiz";
export const DE_PREMIUMS_SLUG = "krankenkassenpraemien-budgetieren";
export const DE_NO_BANK_SLUG = "budget-app-ohne-bankverbindung";
export const DE_TEMPLATE_SLUG = "budget-vorlage-excel-schweiz";

export const DE_GUIDES: readonly Guide[] = [
  {
    slug: DE_COMPARISON_SLUG,
    translationKey: "best-app",
    title: "Beste Budget-App Schweiz: Vergleich 2027",
    description:
      "Zehn Budget-Apps für die Schweiz, verglichen nach Preis, Sprache, CHF und Bankanbindung, mit der Grenze jeder App. Ohne bezahltes Ranking.",
    publishedAt: "2026-08-18",
    updatedAt: "2026-12-06",
    readingMinutes: 7,
  },
  {
    slug: DE_TEMPLATE_SLUG,
    translationKey: "excel-template",
    title: "Budget-Vorlage Excel Schweiz: kostenlos, 12 Monate (2027)",
    description:
      "Lade eine kostenlose Budget-Vorlage für Excel herunter, in Franken, über zwölf Monate, mit Steuern, Prämien, Serafe und Säule 3a. Ohne Anmeldung, auch für Google Sheets und Numbers.",
    publishedAt: "2026-12-06",
    updatedAt: "2026-12-06",
    readingMinutes: 4,
  },
  {
    slug: DE_NO_BANK_SLUG,
    translationKey: "no-bank",
    title: "Budget-App ohne Bankverbindung: 6 Apps für die Schweiz (2027)",
    description:
      "Sechs Budget-Apps, die in der Schweiz ohne Zugang zu deiner Bank funktionieren, mit geprüften Preisen, und die Routine, um dein Budget in zehn Minuten pro Woche von Hand zu führen.",
    publishedAt: "2026-12-06",
    updatedAt: "2026-12-06",
    readingMinutes: 5,
  },
  {
    slug: DE_PREMIUMS_SLUG,
    title: "Krankenkassenprämien 2027 budgetieren",
    description:
      "So verteilst du die Prämienerhöhung 2027 auf die restlichen Monate, mit den offiziellen BAG-Zahlen neben der Quelle.",
    publishedAt: "2026-08-18",
    updatedAt: "2026-10-09",
    readingMinutes: 8,
  },
];

export function getDeGuide(slug: string): Guide {
  const guide = DE_GUIDES.find((candidate) => candidate.slug === slug);
  if (!guide) {
    throw new Error(`German guide missing from registry: ${slug}`);
  }
  return guide;
}
