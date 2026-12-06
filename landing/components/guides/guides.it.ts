import type { Guide } from "./guides";

export const IT_COMPARISON_SLUG = "migliore-app-budget-svizzera";

export const IT_GUIDES: readonly Guide[] = [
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
];

export function getItGuide(slug: string): Guide {
  const guide = IT_GUIDES.find((candidate) => candidate.slug === slug);
  if (!guide) {
    throw new Error(`Italian guide missing from registry: ${slug}`);
  }
  return guide;
}
