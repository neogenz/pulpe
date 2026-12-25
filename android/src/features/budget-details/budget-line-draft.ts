import type {
  BudgetLine,
  BudgetLineCreate,
  BudgetLineUpdate,
  TemplateLineCreateWithoutTemplateId,
  TransactionKind,
  TransactionRecurrence,
} from "pulpe-shared";

import { assetChange } from "@/features/net-worth/account-link";

export interface BudgetLineDraft {
  name: string;
  amount: number | null;
  kind: TransactionKind;
  recurrence: TransactionRecurrence;
  /** The account « d'en face »: paid into, repaid, or drawn from. */
  assetId: string | null;
}

export function emptyBudgetLineDraft(): BudgetLineDraft {
  return {
    name: "",
    amount: null,
    kind: "expense",
    // « Chaque mois » writes into the model and every month after: never by oversight.
    recurrence: "one_off",
    assetId: null,
  };
}

export function budgetLineDraftFrom(line: BudgetLine): BudgetLineDraft {
  return {
    name: line.name,
    amount: line.amount,
    kind: line.kind,
    recurrence: line.recurrence,
    assetId: line.assetId ?? null,
  };
}

export function isBudgetLineDraftSubmittable(draft: BudgetLineDraft): boolean {
  return draft.amount !== null && draft.amount > 0 && draft.name.trim() !== "";
}

/** What is still missing, one thing at a time — the amount before the name. */
export type BudgetLineDraftProblem = "amount" | "name";

export function budgetLineDraftHint(
  draft: BudgetLineDraft,
): BudgetLineDraftProblem | null {
  if (draft.amount === null || draft.amount <= 0) return "amount";
  if (draft.name.trim() === "") return "name";
  return null;
}

export function buildBudgetLineCreate(
  draft: BudgetLineDraft,
  budgetId: string,
): BudgetLineCreate {
  if (draft.amount === null || draft.amount <= 0) {
    throw new Error("A positive amount is required.");
  }

  return {
    budgetId,
    name: draft.name.trim(),
    amount: draft.amount,
    kind: draft.kind,
    recurrence: draft.recurrence,
    // Stated only when set, so an app with the flag off sends today's body.
    ...(draft.assetId !== null ? { assetId: draft.assetId } : {}),
    // The server owns this flag for lines it generates from a template; one
    // typed by hand has no template to have been adjusted away from.
    isManuallyAdjusted: false,
  };
}

/** « Chaque mois »: the same forecast, as a line of the model the budgets are made from. */
export function buildEveryMonthLine(
  draft: BudgetLineDraft,
): Pick<
  TemplateLineCreateWithoutTemplateId,
  "name" | "amount" | "kind" | "recurrence" | "description" | "assetId"
> {
  if (draft.amount === null || draft.amount <= 0) {
    throw new Error("A positive amount is required.");
  }

  return {
    name: draft.name.trim(),
    amount: draft.amount,
    kind: draft.kind,
    recurrence: "fixed",
    description: "",
    ...(draft.assetId !== null ? { assetId: draft.assetId } : {}),
  };
}

/**
 * Only what actually moved. The update schema is partial, and sending back the
 * fields the user did not touch would overwrite a concurrent edit from another
 * device with values that were merely on screen.
 */
export function buildBudgetLineUpdate(
  draft: BudgetLineDraft,
  line: BudgetLine,
): BudgetLineUpdate {
  if (draft.amount === null || draft.amount <= 0) {
    throw new Error("A positive amount is required.");
  }

  const name = draft.name.trim();

  return {
    id: line.id,
    ...(name !== line.name ? { name } : {}),
    ...(draft.amount !== line.amount ? { amount: draft.amount } : {}),
    ...(draft.kind !== line.kind ? { kind: draft.kind } : {}),
    ...(draft.recurrence !== line.recurrence
      ? { recurrence: draft.recurrence }
      : {}),
    ...assetChange({ kind: line.kind, assetId: line.assetId ?? null }, draft),
    // An amount typed over a template's own is precisely what this flag means.
    // A line already adjusted says so again whatever changed: the shared
    // update schema reads a missing flag as `false`, so a rename alone lifted
    // the shield that keeps a regenerated month from overwriting the amount.
    ...(line.isManuallyAdjusted ||
    (draft.amount !== line.amount && line.templateLineId !== null)
      ? { isManuallyAdjusted: true }
      : {}),
  };
}
