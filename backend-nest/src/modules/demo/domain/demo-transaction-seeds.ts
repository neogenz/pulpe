import type { DemoTemplateKey } from './demo-templates';

interface MonthTransactionSpec {
  day: number;
  name: string;
  amount: number;
  tagName: string;
  envelopeName: string;
}

/**
 * The month's actuals, one set per template. `envelopeName` names the prévision
 * each one consumes, and it must exist in the template it is filed under: a
 * themed month whose actuals named standard envelopes showed a budget with
 * nothing consumed at all — the very emptiness the demo exists to disprove.
 * `demo-rows.spec.ts` holds the two sides together.
 *
 * The month in progress only keeps the actuals whose day has already elapsed,
 * so every set opens on the 1st: a prospect landing on the 2nd must still see a
 * consumed envelope.
 */
export const MONTH_TRANSACTION_SPECS: Record<
  DemoTemplateKey,
  readonly MonthTransactionSpec[]
> = {
  STANDARD: [
    {
      day: 1,
      name: 'Migros - Courses',
      amount: 127.85,
      tagName: 'Alimentation',
      envelopeName: 'Courses alimentaires',
    },
    {
      day: 10,
      name: 'Restaurant Molino',
      amount: 78.5,
      tagName: 'Restaurants',
      envelopeName: 'Restaurants/Sorties',
    },
    {
      day: 15,
      name: 'Coop - Courses',
      amount: 94.2,
      tagName: 'Alimentation',
      envelopeName: 'Courses alimentaires',
    },
  ],
  VACATIONS: [
    {
      day: 1,
      name: 'Swiss - Billets',
      amount: 742,
      tagName: 'Voyage',
      envelopeName: "Billets d'avion",
    },
    {
      day: 10,
      name: 'Hôtel Bellavista',
      amount: 1180,
      tagName: 'Voyage',
      envelopeName: 'Hôtel (7 nuits)',
    },
    {
      day: 15,
      name: 'Excursions & restaurants',
      amount: 486.3,
      tagName: 'Loisirs',
      envelopeName: 'Budget vacances',
    },
  ],
  SAVINGS: [
    {
      day: 1,
      name: 'Aldi - Courses',
      amount: 68.3,
      tagName: 'Alimentation',
      envelopeName: 'Courses (budget serré)',
    },
    {
      day: 10,
      name: 'Denner - Courses',
      amount: 74.15,
      tagName: 'Alimentation',
      envelopeName: 'Courses (budget serré)',
    },
    {
      day: 15,
      name: 'Pharmacie - dépannage',
      amount: 42.9,
      tagName: 'Santé',
      envelopeName: 'Minimum vital',
    },
  ],
  HOLIDAYS: [
    {
      day: 1,
      name: 'Manor - Cadeaux',
      amount: 245,
      tagName: 'Cadeaux',
      envelopeName: 'Cadeaux famille',
    },
    {
      day: 10,
      name: 'Traiteur - Repas de fêtes',
      amount: 318.5,
      tagName: 'Alimentation',
      envelopeName: 'Repas de fêtes',
    },
    {
      day: 15,
      name: 'Jumbo - Décorations',
      amount: 87.9,
      tagName: 'Maison',
      envelopeName: 'Décorations',
    },
  ],
};
