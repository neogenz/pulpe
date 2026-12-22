import {
  BudgetFormulas,
  type BudgetLine,
  type SupportedCurrency,
  type Transaction,
  type TransactionKind,
} from "pulpe-shared";

import {
  effectBlockFor,
  type ImpactBlockContent,
} from "@/features/budget-details/components/impact-confirm-sheet";
import { formatAmount } from "@/core/ui/amount-format";
import {
  type AccountLine,
  type DisponibleImpact,
  effectOf,
  type EffectContext,
  NO_EFFECT_CONTEXT,
  transactionItem,
} from "@/features/budget-details/month-impact";

export interface MovementImpact extends DisponibleImpact {
  /** What is left on the chosen prévision, before and after; null without one. */
  lineBefore: number | null;
  lineAfter: number | null;
  /** The accounts the movement moves, flag on. */
  accounts: AccountLine[];
  onceChecked: boolean;
}

export interface MovementDraft {
  kind: TransactionKind;
  amount: number;
  /** Null is a movement no prévision covers. */
  lineId: string | null;
  /** The « Compte » of a free movement; the prévision's wins when there is one. */
  accountId?: string | null;
  /** The counterpart account (« Versée sur / Dette remboursée / Tiré de ») of a free movement. */
  assetId?: string | null;
  isChecked?: boolean;
}

/**
 * What a movement does to the disponible and to its accounts, judged by the
 * shared calculator over the whole month (both sides). `replacingId` is the
 * movement being edited, which leaves the "after" month for the draft to take
 * its place; `null` when nothing worth saying changes. Port of
 * `MovementImpact.compute` on iOS.
 */
export function computeMovementImpact(input: {
  lines: readonly BudgetLine[];
  transactions: readonly Transaction[];
  rollover: number;
  separatedIds?: ReadonlySet<string>;
  context?: EffectContext;
  replacingId?: string;
  draft: MovementDraft;
}): MovementImpact | null {
  const { lines, rollover, draft } = input;
  const transactions = input.transactions as Transaction[];
  const lineList = lines as BudgetLine[];
  const stored = transactions.find((tx) => tx.id === input.replacingId);
  const effect = effectOf(
    {
      lines: lineList,
      transactions,
      rollover,
      separatedIds: input.separatedIds,
    },
    input.context ?? NO_EFFECT_CONTEXT,
    stored === undefined ? null : transactionItem(stored),
    {
      type: "transaction",
      id: stored?.id,
      kind: draft.kind,
      amount: draft.amount,
      accountId: draft.accountId ?? null,
      assetId: draft.assetId ?? null,
      budgetLineId: draft.lineId,
      checkedAt: stored
        ? stored.checkedAt
        : draft.isChecked === true
          ? new Date().toISOString()
          : null,
    },
  );
  if (effect === null) return null;

  const drafted = [
    ...transactions.filter((tx) => tx.id !== input.replacingId),
    { kind: draft.kind, amount: draft.amount, budgetLineId: draft.lineId },
  ] as Transaction[];
  const line = lines.find((candidate) => candidate.id === draft.lineId);

  return {
    ...effect,
    lineBefore:
      line === undefined
        ? null
        : BudgetFormulas.calculateConsumption(line, transactions).available,
    lineAfter:
      line === undefined
        ? null
        : BudgetFormulas.calculateConsumption(line, drafted).available,
  };
}

/** The note under the figures, as data: the sheet owns the words. */
export type ImpactNote =
  | { kind: "covered"; lineName: string; before: number; after: number }
  | { kind: "overLine"; lineName: string; accountName?: string }
  | { kind: "uncovered" };

export function impactNote(
  impact: MovementImpact,
  line: BudgetLine | undefined,
  /** Set when the prévision belongs to a separated account: its surplus leaves that account, not the disponible. */
  separatedAccountName?: string,
): ImpactNote | null {
  if (
    line !== undefined &&
    impact.lineBefore !== null &&
    impact.lineAfter !== null
  ) {
    if (separatedAccountName !== undefined) {
      return impact.lineAfter < 0
        ? {
            kind: "overLine",
            lineName: line.name,
            accountName: separatedAccountName,
          }
        : {
            kind: "covered",
            lineName: line.name,
            before: Math.max(impact.lineBefore, 0),
            after: Math.max(impact.lineAfter, 0),
          };
    }
    if (impact.tone === "neutral") {
      return {
        kind: "covered",
        lineName: line.name,
        before: Math.max(impact.lineBefore, 0),
        after: Math.max(impact.lineAfter, 0),
      };
    }
    return impact.tone === "over"
      ? { kind: "overLine", lineName: line.name }
      : null;
  }
  return impact.tone === "over" ? { kind: "uncovered" } : null;
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** What the movement sheet's impact block says: the shared block's content. */
export function movementImpactContent(
  t: Translate,
  impact: MovementImpact,
  line: BudgetLine | undefined,
  currency: SupportedCurrency,
  kind: TransactionKind,
  separatedAccountName?: string,
): ImpactBlockContent {
  const note = impactNote(impact, line, separatedAccountName);
  return effectBlockFor(
    t,
    impact,
    currency,
    kind,
    note === null
      ? undefined
      : t(
          note.kind === "overLine" && note.accountName !== undefined
            ? "budgets.mutations.activity.impact.note.overLineSeparated"
            : `budgets.mutations.activity.impact.note.${note.kind}`,
          {
            name: "lineName" in note ? note.lineName : "",
            account: "accountName" in note ? note.accountName : "",
            before: "before" in note ? formatAmount(note.before, currency) : "",
            after: "after" in note ? formatAmount(note.after, currency) : "",
          },
        ),
  );
}
