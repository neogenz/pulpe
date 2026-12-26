import type {
  BudgetTemplate,
  TemplateLine as TemplateLineApi,
  TemplateLineCreateWithoutTemplateId,
  TemplateLinesPropagationSummary,
  TemplateLineUpdate,
} from 'pulpe-shared';
import {
  type ClearableFx,
  type Fx,
  fxOrNull,
} from '@common/utils/currency-metadata.mapper';
import { savingsGoalIdForKind } from '@common/utils/savings-goal-link';
import type { Tables } from '../../../types/database.types';

export type TemplateRow = Tables<'template'>;

export type TemplateLineRow = Tables<'template_line'>;

export type MonthlyBudgetRow = Tables<'monthly_budget'>;

export type { BudgetTemplate };

/**
 * The API shape itself, decrypted by the repository: controllers send it as is.
 * The keys the schema leaves optional for an older server are always set here.
 */
export type TemplateLine = TemplateLineApi &
  Required<Pick<TemplateLineApi, 'accountId' | 'tagIds'>>;

/**
 * A new line in plain amounts, the repository encrypts them. The four FX fields
 * are required: the strict `create_template_with_lines` payload refuses a
 * missing key.
 */
export type TemplateLineCreateInput = Omit<
  TemplateLineCreateWithoutTemplateId,
  keyof Fx
> &
  Required<Fx>;

/** A goal only lives on a saving line; what the client left out is stored as null. */
export function toTemplateLineCreateInput(
  line: ClearableFx<TemplateLineCreateWithoutTemplateId>,
): TemplateLineCreateInput {
  return {
    ...line,
    ...fxOrNull(line),
    savingsGoalId: savingsGoalIdForKind(line.kind, line.savingsGoalId),
    assetId: line.assetId ?? null,
    accountId: line.accountId ?? null,
  };
}

/** An absent key leaves the column alone, null clears it. Present `tagIds` replace the whole set. */
export type TemplateLineUpdatePatch = ClearableFx<TemplateLineUpdate>;

/**
 * Input shape for `create_template_with_lines` RPC orchestration. Plain numbers —
 * repo encrypts amounts and validates Zod payload internally before the RPC call.
 */
export interface CreateTemplateWithLinesInput {
  userId: string;
  name: string;
  description: string | undefined;
  isDefault: boolean;
  lines: TemplateLineCreateInput[];
}

/** One line of `apply_template_line_operations_with_tags`: a created line carries every field, an updated one what changes. */
export type TemplateLineRpcUpdate = TemplateLineUpdatePatch & {
  id: string;
  /** Budget occurrences skipped when this line is first propagated. */
  excludedBudgetIds?: string[];
};

/**
 * Bulk operations input for the atomic scalar + tag wrapper. Both updated and
 * created lines are post-insert items with assigned `id`s — repo encrypts
 * amounts and separates tagIds before invoking the single transactional RPC.
 */
export interface BulkTemplateLineOperationsInput {
  templateId: string;
  budgetIds: string[];
  deleteIds: string[];
  updatedLines: TemplateLineRpcUpdate[];
  createdLines: TemplateLineRpcUpdate[];
}

export interface TemplateUsageBudget {
  id: string;
  month: number;
  year: number;
  description: string;
}

/**
 * Composite — a template with its lines, returned by create flows.
 */
export interface TemplateWithLines {
  template: BudgetTemplate;
  lines: TemplateLine[];
}

/**
 * Result of `bulk-template-line-operations` use case — entities returned
 * for created/updated, IDs for deleted, plus propagation summary metadata.
 */
export interface BulkTemplateLineOperationsResult {
  deletedIds: string[];
  updatedLines: TemplateLine[];
  createdLines: TemplateLine[];
  propagation: TemplateLinesPropagationSummary;
}

/** The template lines of one separated account (PUL-388). */
export interface SeparatedTemplateLines {
  accountId: string;
  accountName: string;
  lines: TemplateLine[];
}

/** A template's lines by side: the budget's, then one entry per separated account. */
export interface TemplateLinesBySide {
  lines: TemplateLine[];
  separatedAccounts: SeparatedTemplateLines[];
}

/**
 * Result of a bulk template-line operations RPC. The repo encrypts inputs,
 * invokes the RPC atomically (all template + budget writes in a single SQL
 * transaction), then re-fetches and decrypts the affected template_line rows
 * before returning.
 */
export interface BulkTemplateLineOperationsRepoResult {
  affectedBudgetIds: string[];
  updatedLines: TemplateLine[];
  createdLines: TemplateLine[];
}
