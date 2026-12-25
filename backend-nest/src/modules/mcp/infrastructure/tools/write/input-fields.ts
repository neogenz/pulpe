import { z } from 'zod';
import {
  budgetSchema,
  supportedCurrencySchema,
  transactionKindSchema,
  transactionRecurrenceSchema,
} from 'pulpe-shared';

/** Fields several tools ask for with the same words. A tool that says it differently keeps its own. */
export const period = z.object({
  month: budgetSchema.shape.month.describe('Mois, 1 pour janvier'),
  year: budgetSchema.shape.year.describe('Année'),
});

export const amount = z
  .number()
  .positive()
  .describe('Montant tel que l’utilisateur l’a dit');
export const kind = transactionKindSchema.describe(
  'income = revenu, expense = dépense, saving = épargne',
);
export const recurrence = transactionRecurrenceSchema
  .optional()
  .describe('fixed = Mensuel, one_off = Ponctuel. À demander si non dit');
export const currency = supportedCurrencySchema
  .optional()
  .describe(
    'Devise du montant, seulement si l’utilisateur en nomme une. Défaut : celle de ses réglages',
  );

export const newName = z
  .string()
  .min(1)
  .max(100)
  .optional()
  .describe('Nouvel intitulé');
export const newAmount = z
  .number()
  .positive()
  .optional()
  .describe('Nouveau montant tel que l’utilisateur l’a dit');
export const newKind = transactionKindSchema
  .optional()
  .describe('Nouvelle nature');
export const newRecurrence = transactionRecurrenceSchema
  .optional()
  .describe('fixed = Mensuel, one_off = Ponctuel');
export const newCurrency = supportedCurrencySchema
  .optional()
  .describe(
    'Devise du nouveau montant, seulement si l’utilisateur en nomme une',
  );
