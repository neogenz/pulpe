import type { Guide } from "./guides";

export const IT_COMPARISON_SLUG = "migliore-app-budget-svizzera";
export const IT_TEMPLATE_SLUG = "modello-budget-excel-svizzera";

export const IT_GUIDE_LIST = [
  {
    slug: IT_TEMPLATE_SLUG,
    translationKey: "excel-template",
    title: "Modello di budget Excel gratuito per la Svizzera (2027, 12 mesi)",
    description:
      "Scarica un modello di budget Excel gratuito, in franchi, su dodici mesi, con imposte, premi, Serafe e pilastro 3a. Senza registrazione, compatibile con Google Sheets e Numbers.",
    publishedAt: "2026-12-06",
    updatedAt: "2026-12-06",
    readingMinutes: 4,
  },
  {
    slug: IT_COMPARISON_SLUG,
    translationKey: "best-app",
    title: "Migliore app di budget in Svizzera: confronto 2027",
    description:
      "Dieci app di budget usabili in Svizzera, confrontate su prezzo, lingue, franco svizzero e collegamento bancario, con il limite di ognuna. Senza classifica a pagamento.",
    publishedAt: "2026-12-06",
    updatedAt: "2026-12-06",
    readingMinutes: 7,
  },
] as const satisfies readonly Guide[];

export const IT_GUIDES: readonly Guide[] = IT_GUIDE_LIST;
