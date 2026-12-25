import type { Database } from '../../../types/database.types';

type Enums = Database['public']['Enums'];

export interface DemoLineSpec {
  name: string;
  amount: number;
  kind: Enums['transaction_kind'];
  recurrence: Enums['transaction_recurrence'];
}

function line(
  name: string,
  amount: number,
  kind: DemoLineSpec['kind'],
  recurrence: DemoLineSpec['recurrence'],
): DemoLineSpec {
  return { name, amount, kind, recurrence };
}

export type DemoTemplateKey = 'STANDARD' | 'VACATIONS' | 'SAVINGS' | 'HOLIDAYS';

/** `monthDescription` is the description of each month that runs on the template. */
export const DEMO_TEMPLATES: Record<
  DemoTemplateKey,
  {
    name: string;
    description: string;
    isDefault: boolean;
    monthDescription: string;
    lines: DemoLineSpec[];
  }
> = {
  STANDARD: {
    name: '💰 Mois Standard',
    description:
      'Mon budget mensuel habituel avec toutes mes dépenses récurrentes',
    isDefault: true,
    monthDescription: 'Budget mensuel standard',
    lines: [
      line('Salaire net', 6500, 'income', 'fixed'),
      line('Freelance design', 800, 'income', 'one_off'),
      line('Loyer', 1850, 'expense', 'fixed'),
      line('Charges', 180, 'expense', 'fixed'),
      line('Assurance maladie', 385, 'expense', 'fixed'),
      line('Abonnement mobile', 69, 'expense', 'fixed'),
      line('Internet & TV', 89, 'expense', 'fixed'),
      line('Abonnement CFF', 185, 'expense', 'fixed'),
      line('Assurance RC/Ménage', 35, 'expense', 'fixed'),
      line('Netflix & Spotify', 38, 'expense', 'fixed'),
      line('Salle de sport', 99, 'expense', 'fixed'),
      line('Courses alimentaires', 600, 'expense', 'one_off'),
      line('Restaurants/Sorties', 400, 'expense', 'one_off'),
      line('Shopping vêtements', 200, 'expense', 'one_off'),
      line('Essence/Parking', 150, 'expense', 'one_off'),
      line('Pharmacie/Santé', 80, 'expense', 'one_off'),
      line('Coiffeur/Beauté', 120, 'expense', 'one_off'),
      line('Divers/Imprévus', 150, 'expense', 'one_off'),
      line('Épargne logement', 1000, 'saving', 'fixed'),
      line('3ème pilier', 580, 'saving', 'fixed'),
      line("Fonds d'urgence", 300, 'saving', 'fixed'),
    ],
  },
  VACATIONS: {
    name: '✈️ Mois Vacances',
    description:
      'Budget spécial pour les mois avec voyages et sorties supplémentaires',
    isDefault: false,
    monthDescription: "Budget vacances d'été ☀️",
    lines: [
      line('Salaire net', 6500, 'income', 'fixed'),
      line('13ème salaire', 2500, 'income', 'one_off'),
      line('Loyer', 1850, 'expense', 'fixed'),
      line('Charges', 180, 'expense', 'fixed'),
      line('Assurance maladie', 385, 'expense', 'fixed'),
      line('Abonnements divers', 281, 'expense', 'fixed'),
      line("Billets d'avion", 800, 'expense', 'one_off'),
      line('Hôtel (7 nuits)', 1200, 'expense', 'one_off'),
      line('Budget vacances', 1500, 'expense', 'one_off'),
      line('Assurance voyage', 85, 'expense', 'one_off'),
      line('3ème pilier', 580, 'saving', 'fixed'),
    ],
  },
  SAVINGS: {
    name: '🎯 Mois Économies Renforcées',
    description: "Focus sur l'épargne avec réduction des dépenses variables",
    isDefault: false,
    monthDescription: "Focus sur l'épargne ce mois-ci 💪",
    lines: [
      line('Salaire net', 6500, 'income', 'fixed'),
      line('Vente Anibis', 200, 'income', 'one_off'),
      line('Loyer', 1850, 'expense', 'fixed'),
      line('Charges', 180, 'expense', 'fixed'),
      line('Assurance maladie', 385, 'expense', 'fixed'),
      line('Abonnements essentiels', 154, 'expense', 'fixed'),
      line('Courses (budget serré)', 400, 'expense', 'one_off'),
      line('Transport', 185, 'expense', 'fixed'),
      line('Minimum vital', 200, 'expense', 'one_off'),
      line('Épargne logement', 1700, 'saving', 'fixed'),
      line('3ème pilier', 580, 'saving', 'fixed'),
      line('Investissement ETF', 400, 'saving', 'fixed'),
      line("Fonds d'urgence", 400, 'saving', 'fixed'),
    ],
  },
  HOLIDAYS: {
    name: '🎄 Mois de Fêtes',
    description:
      'Budget adapté pour les périodes de fêtes avec cadeaux et repas',
    isDefault: false,
    monthDescription: "Budget des fêtes de fin d'année 🎄",
    lines: [
      line('Salaire net', 6500, 'income', 'fixed'),
      line("Prime de fin d'année", 3000, 'income', 'one_off'),
      line('Loyer', 1850, 'expense', 'fixed'),
      line('Charges', 180, 'expense', 'fixed'),
      line('Assurances diverses', 420, 'expense', 'fixed'),
      line('Abonnements', 281, 'expense', 'fixed'),
      line('Cadeaux famille', 800, 'expense', 'one_off'),
      line('Cadeaux amis', 400, 'expense', 'one_off'),
      line('Repas de fêtes', 600, 'expense', 'one_off'),
      line('Décorations', 150, 'expense', 'one_off'),
      line('Sorties festives', 500, 'expense', 'one_off'),
      line('Tenue de soirée', 350, 'expense', 'one_off'),
      line('Épargne logement', 1000, 'saving', 'fixed'),
      line('3ème pilier', 580, 'saving', 'fixed'),
    ],
  },
};

/** The themed months are fixed by the calendar. */
export function templateKeyForMonth(month: number): DemoTemplateKey {
  if (month === 12) return 'HOLIDAYS';
  if (month === 7 || month === 8) return 'VACATIONS';
  if (month === 3 || month === 9) return 'SAVINGS';
  return 'STANDARD';
}
