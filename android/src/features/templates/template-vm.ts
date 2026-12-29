import {
  BudgetFormulas,
  type BudgetTemplate,
  compareBudgetPeriods,
  getBudgetPeriodForDate,
  type TemplateLine,
  templateLineEffect,
  type TemplateUsageResponse,
  type TransactionKind,
} from "pulpe-shared";

import {
  type DisponibleImpact,
  effectOf,
  type EffectContext,
  lineItem,
  type MonthEffect,
  type MonthLedger,
  NO_EFFECT_CONTEXT,
} from "@/features/budget-details/month-impact";

/** Same ceiling as iOS (`AppConfiguration.maxTemplates`). */
export const MAX_TEMPLATES = 5;

/** Every line the template holds, the budget's and the separated accounts': all of them go with it. */
export function templateLineCount(view: {
  lines: readonly unknown[];
  separatedAccounts: readonly { lines: readonly unknown[] }[];
}): number {
  return view.separatedAccounts.reduce(
    (total, account) => total + account.lines.length,
    view.lines.length,
  );
}

/** The template new months start from: the default one, else the first. */
export function defaultTemplate(
  templates: BudgetTemplate[],
): BudgetTemplate | undefined {
  return (
    templates.find((template) => template.isDefault === true) ?? templates[0]
  );
}

/** The default template leads; the others keep the server's order. */
export function defaultFirst(templates: BudgetTemplate[]): BudgetTemplate[] {
  return [...templates].sort(
    (a, b) => Number(b.isDefault === true) - Number(a.isDefault === true),
  );
}

export type TemplateUsage = TemplateUsageResponse["data"];

/** Income first, then what leaves — the order every other screen reads in. */
const SECTION_ORDER: TransactionKind[] = ["income", "expense", "saving"];

export interface TemplateLineSection {
  kind: TransactionKind;
  lines: TemplateLine[];
  total: number;
}

export function templateLineSections(
  lines: TemplateLine[],
): TemplateLineSection[] {
  return SECTION_ORDER.map((kind) => {
    const section = lines.filter((line) => line.kind === kind);
    return {
      kind,
      lines: section,
      total: section.reduce((total, line) => total + line.amount, 0),
    };
  }).filter((section) => section.lines.length > 0);
}

/**
 * How many budgets an edit would actually reach.
 *
 * A model can have generated budgets for periods already gone; propagation only
 * touches the current period and the ones after it, so announcing the raw usage
 * count would overstate what the user is about to change. The current period
 * follows the user's payday, not the calendar month.
 */
export function propagationBudgetCount(
  usage: TemplateUsage,
  payDayOfMonth: number | null | undefined,
  now = new Date(),
): number {
  const current = getBudgetPeriodForDate(now, payDayOfMonth);

  return usage.budgets.filter(
    (budget) => compareBudgetPeriods(budget, current) >= 0,
  ).length;
}

export function canCreateTemplate(templateCount: number): boolean {
  return templateCount < MAX_TEMPLATES;
}

/**
 * The current period when its budget was built from this model, so the
 * propagation step can speak of « novembre » rather than « tes mois déjà
 * créés ». Null when the month does not follow the model.
 */
export function propagationCurrentPeriod(
  usage: TemplateUsage,
  payDayOfMonth: number | null | undefined,
  now = new Date(),
): { month: number; year: number } | null {
  const current = getBudgetPeriodForDate(now, payDayOfMonth);
  return usage.budgets.some(
    (budget) => compareBudgetPeriods(budget, current) === 0,
  )
    ? current
    : null;
}

/** What a model leaves to spend at the start of a month: its lines' balance. */
export function templateAvailable(lines: TemplateLine[]): number {
  return BudgetFormulas.calculateTemplateTotals(lines).balance;
}

/** The month's copy of a model line, null once it was changed by hand there. */
export function followingMonthLine(
  ledger: MonthLedger,
  templateLineId: string,
): MonthLedger["lines"][number] | null {
  return (
    ledger.lines.find(
      (line) =>
        line.templateLineId === templateLineId && !line.isManuallyAdjusted,
    ) ?? null
  );
}

/**
 * The current month's « disponible » and accounts before and after the edited
 * model line reaches it. Null when the month holds no copy of the line that
 * follows the model (never built from it, or changed by hand there), or when
 * the edit changes nothing the shared calculator counts.
 */
export function propagationAvailableImpact(
  ledger: MonthLedger,
  templateLineId: string,
  edit: {
    amount: number;
    kind: TransactionKind;
    accountId?: string | null;
    assetId?: string | null;
  },
  context: EffectContext = NO_EFFECT_CONTEXT,
): MonthEffect | null {
  const monthLine = followingMonthLine(ledger, templateLineId);
  if (monthLine === null) return null;
  return effectOf(ledger, context, lineItem(monthLine), {
    ...lineItem(monthLine),
    ...edit,
    accountId:
      edit.accountId === undefined
        ? (monthLine.accountId ?? null)
        : edit.accountId,
  });
}

/**
 * The model's starting disponible once the line is added, changed or removed:
 * the lines of separated accounts stay out of it.
 */
export function templateStartEffect(
  lines: TemplateLine[],
  separatedIds: ReadonlySet<string>,
  before: TemplateLine | null,
  after: Pick<TemplateLine, "kind" | "amount" | "accountId"> | null,
): DisponibleImpact | null {
  const effect = templateLineEffect({ lines, separatedIds, before, after });
  return effect === null
    ? null
    : {
        ...effect,
        tone: effect.delta === 0 ? "neutral" : effect.delta < 0 ? "over" : "ok",
      };
}
