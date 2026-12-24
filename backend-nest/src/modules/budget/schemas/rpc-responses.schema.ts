import { z } from 'zod';

const createdBudgetSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().nullable(),
  template_id: z.string().uuid(),
  month: z.number().int().min(1).max(12),
  year: z.number().int(),
  description: z.string(),
  ending_balance: z.number().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const createBudgetsFromTemplateResponseSchema = z.strictObject({
  budgets: z.array(createdBudgetSchema).min(1),
});

export const generateBudgetsFromTemplateResponseSchema = z.strictObject({
  created_budget_ids: z.array(z.string().uuid()),
  skipped_months: z.array(
    z.strictObject({
      month: z.number().int().min(1).max(12),
      year: z.number().int().min(2020),
    }),
  ),
});

const generatedBudgetIdsSchema = z.object({
  created_budget_ids: z.array(z.string().uuid()),
});

export function extractGeneratedBudgetIds(data: unknown): string[] {
  const result = generatedBudgetIdsSchema.safeParse(data);
  return result.success ? result.data.created_budget_ids : [];
}
