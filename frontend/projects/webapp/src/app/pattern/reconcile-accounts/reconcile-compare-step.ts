import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  LOCALE_ID,
  output,
  viewChild,
  viewChildren,
  type ElementRef,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslocoPipe } from '@jsverse/transloco';
import { differenceInCalendarDays } from 'date-fns';
import {
  availableAfterNote,
  bankBreakdown,
  comparisonScreen,
  gapClosedByChecks,
  getBudgetPeriodDates,
  getBudgetPeriodForDate,
  periodFromIndex,
  periodIndex,
  isSalaryMaybeEarly,
  matchedBreakdown,
  moneyDifference,
  chosenUncheckedMovements,
  gapMatchingAccounts,
  rankedPointingCandidates,
  type SeparatedCandidates,
  type Asset,
  type BudgetLine,
  type ComparisonScreen,
  type EarlierSeparatedMonth,
  type MatchedBreakdown,
  type SeparatedAccountMovements,
  type SeparatedDeduction,
  type SupportedCurrency,
  type Transaction,
  type TransactionKind,
} from 'pulpe-shared';

import {
  calculateAllConsumptions,
  isLineEffectivelyChecked,
} from '@core/budget';
import { AppCurrencyPipe, CURRENCY_CONFIG } from '@core/currency';
import { formatAmountNumber } from '@ui/amount/amount';

/** Stands in for the amount in a translation, which is then split around it to mask the amount alone. */
export const AMOUNT_SLOT = '\u0000';

/** An amount and its currency never part across two lines, and a negative one takes the true minus of `signed`. */
export function money(value: number, currency: SupportedCurrency): string {
  return (new AppCurrencyPipe().transform(value, currency) ?? '')
    .replaceAll(' ', ' ')
    .replace('-', '−');
}

/** An item of the month that checking moves the compared figure: a movement or a prévision. */
export interface SuggestionRow {
  readonly source: 'transaction' | 'budgetLine';
  readonly kind: TransactionKind;
  readonly id: string;
  readonly name: string;
  readonly amount: number;
  /** The movement's date; `null` for a prévision. */
  readonly date: string | null;
  /** Checking it leaves no gap, and its amount is the gap itself (spec §4.2). */
  readonly settles: boolean;
  /** The earlier month a separated account's item belongs to; `null` for the compared month. */
  readonly month: { readonly month: number; readonly year: number } | null;
  /** Its real state: a row touched in this comparison stays listed, checked or not. */
  readonly checked: boolean;
}

/** A row tapped in this comparison, with the place it held at the first tap. */
export interface TouchedRow {
  readonly row: SuggestionRow;
  readonly index: number;
}

/**
 * The ranked suggestions, where each touched row keeps its place and the
 * others fill the remaining ones in their order, without duplicates.
 */
export function suggestionList(
  ranked: readonly SuggestionRow[],
  touched: readonly TouchedRow[],
): SuggestionRow[] {
  const touchedIds = new Set(touched.map(({ row }) => row.id));
  const fill = ranked.filter((row) => !touchedIds.has(row.id));
  const placed = [...touched].sort((a, b) => a.index - b.index);
  const list: SuggestionRow[] = [];
  let t = 0;
  let f = 0;
  while (t < placed.length || f < fill.length) {
    if (
      t < placed.length &&
      (placed[t].index <= list.length || f >= fill.length)
    ) {
      list.push(placed[t++].row);
    } else {
      list.push(fill[f++]);
    }
  }
  return list;
}

export interface Comparison {
  /** « À la banque »: the typed total. */
  readonly onAccounts: number;
  /** One « Dont … » line per chosen separated account; empty keeps « Sur tes comptes ». */
  readonly deductions: readonly SeparatedDeduction[];
  /** « Pour ton budget »: the bank total minus the chosen accounts. */
  readonly forBudget: number;
  readonly compared: number;
  /** The figure before the first check of this comparison, once a check moved it. */
  readonly comparedBefore: number | null;
  /** « Dans Pulpe, déjà pointé »: the month's realized balance, the Accueil's « Solde pointé ». */
  readonly realized: number;
  /** The realized balance at the first check of this comparison, once a check moved it. */
  readonly realizedBefore: number | null;
  /** A shown suggestion is a saving: « Pointe les dépenses et l'épargne ». */
  readonly hasSaving: boolean;
  /** « Voir les autres » was pressed: the list holds every item still to check. */
  readonly isShowingOthers: boolean;
  /** How much nearer zero the gap came since the first check: a check that widens it finds nothing. */
  readonly found: number;
  readonly gap: number;
  /** The month compared: an earlier row shows its year when it differs. */
  readonly period: { readonly month: number; readonly year: number };
  /** The unchecked separated accounts worth exactly the gap: their money may be on the compared account. */
  readonly gapMatches: readonly Pick<Asset, 'id' | 'name' | 'latestValue'>[];
  readonly screen: ComparisonScreen;
  readonly suggestions: readonly SuggestionRow[];
  /** Items left to check beyond the suggestions, as the budget's « À pointer » list shows them. */
  readonly othersCount: number;
  readonly note: { readonly before: number; readonly after: number };
  readonly matched: MatchedBreakdown;
  /** The day of the month the next period starts: « Reviens comparer le 25 ». */
  readonly nextPayDay: number;
}

export interface ComparisonInput {
  readonly onAccountsCents: number;
  /** The separated accounts whose money is on the compared account, at their value today. */
  readonly chosen: readonly Asset[];
  /** Every separated account offered by « Choisir »: the chosen ones are subtracted, the others may match the gap. */
  readonly offered: readonly Asset[];
  /** Every separated account's movements of the month; only the chosen ones count. */
  readonly separatedAccounts: readonly SeparatedAccountMovements[];
  /** The earlier months' items still to point, as the server reads them. */
  readonly earlier: readonly EarlierSeparatedMonth[];
  readonly period: { readonly month: number; readonly year: number };
  readonly currency: SupportedCurrency;
  readonly realizedBalance: number;
  /** « Disponible à dépenser » of the month. */
  readonly available: number;
  readonly budgetLines: readonly BudgetLine[];
  readonly transactions: readonly Transaction[];
  readonly comparedBefore: number | null;
  readonly realizedBefore: number | null;
  readonly isDismissed: boolean;
  /** The person is on the suggestions: no check or uncheck changes the screen. */
  readonly isOnList: boolean;
  readonly touched: readonly TouchedRow[];
  /** « Voir les autres » was pressed: the month's other items to check join the list. */
  readonly isShowingOthers: boolean;
  readonly payDayOfMonth: number | null;
  readonly today: Date;
}

/** Step 2's numbers and screen, from the shared rules (spec.md §4). */
export function buildComparison(input: ComparisonInput): Comparison {
  const { budgetLines, transactions } = input;
  const breakdown = bankBreakdown({
    totalCents: input.onAccountsCents,
    realizedBalance: input.realizedBalance,
    chosen: input.chosen,
  });
  const { gap, compared } = breakdown;
  const comparedBefore =
    input.comparedBefore === compared ? null : input.comparedBefore;
  const everySeparated = [
    ...input.separatedAccounts,
    ...input.earlier.flatMap((month) => month.separatedAccounts),
  ];
  const earlierMonthOf = new Map(
    input.earlier.flatMap(({ month, year, separatedAccounts }) =>
      separatedAccounts.flatMap((account) =>
        [...account.budgetLines, ...account.transactions].map(
          ({ id }) => [id, { month, year }] as const,
        ),
      ),
    ),
  );
  const separatedLines = everySeparated.flatMap((s) => s.budgetLines);
  const separatedTransactions = everySeparated.flatMap((s) => s.transactions);
  const separated: SeparatedCandidates = {
    accounts: input.chosen,
    budgetLines: separatedLines,
    transactions: separatedTransactions,
    baseCurrency: input.currency,
    now: input.today.toISOString(),
  };
  const findItem = (source: SuggestionRow['source'], id: string) =>
    source === 'budgetLine'
      ? [...budgetLines, ...separatedLines].find((line) => line.id === id)
      : [...transactions, ...separatedTransactions].find(
          (transaction) => transaction.id === id,
        );
  const ranked = rankedPointingCandidates(
    gap,
    budgetLines,
    transactions,
    input.chosen.length > 0 ? separated : undefined,
  ).flatMap(({ source, id, remainingGap }): SuggestionRow[] => {
    const item = findItem(source, id);
    if (!item) return [];
    const date = 'transactionDate' in item ? item.transactionDate : null;
    return [
      {
        id,
        source,
        kind: item.kind,
        name: item.name,
        amount: item.amount,
        date,
        // A 120 movement on a checked 100 prévision closes a 20 gap: ranked
        // first, but not shown as the exact amount.
        settles:
          remainingGap === 0 &&
          moneyDifference(item.amount, Math.abs(gap)) === 0,
        month: earlierMonthOf.get(id) ?? null,
        checked: false,
      },
    ];
  });
  // The budget's « À pointer » list: a checked prévision hides its movements.
  // Only the compared month's own movements: « Voir les autres » lists them here.
  const chosenUnchecked = chosenUncheckedMovements({
    ...separated,
    budgetLines: input.separatedAccounts.flatMap((s) => s.budgetLines),
    transactions: input.separatedAccounts.flatMap((s) => s.transactions),
  });
  const shownLines = [...budgetLines, ...chosenUnchecked.budgetLines];
  const shownTransactions = [...transactions, ...chosenUnchecked.transactions];
  // Pointed movements count too: an income already consumed a withdrawal.
  const consumption = calculateAllConsumptions(shownLines, [
    ...transactions,
    ...separatedTransactions,
  ]);
  const shownLineIds = new Set(
    shownLines
      .filter((line) => !isLineEffectivelyChecked(line, consumption))
      .map((line) => line.id),
  );
  const toCheckIds = new Set([
    ...shownLineIds,
    ...shownTransactions
      .filter(
        (transaction) =>
          transaction.checkedAt === null &&
          (transaction.budgetLineId === null ||
            shownLineIds.has(transaction.budgetLineId)),
      )
      .map((transaction) => transaction.id),
  ]);
  // A page row reads its real state; an earlier month's row, which the server
  // no longer lists once checked, keeps the last write that went through.
  const touchedRows = input.touched.map(({ row, index }) => {
    const live = findItem(row.source, row.id);
    return {
      index,
      row: { ...row, checked: live ? live.checkedAt != null : row.checked },
    };
  });
  const suggestions = suggestionList(ranked, touchedRows);
  const rankedIds = new Set(ranked.map((row) => row.id));
  const others: SuggestionRow[] = [
    ...shownLines.map((line) => ({
      source: 'budgetLine' as const,
      item: line,
    })),
    ...shownTransactions.map((transaction) => ({
      source: 'transaction' as const,
      item: transaction,
    })),
  ]
    .filter(({ item }) => toCheckIds.has(item.id) && !rankedIds.has(item.id))
    .map(({ source, item }) => ({
      source,
      id: item.id,
      kind: item.kind,
      name: item.name,
      amount: item.amount,
      date: 'transactionDate' in item ? item.transactionDate : null,
      settles: false,
      month: null,
      checked: false,
    }));
  // The screen still reads the ranked list only: the others never decide it.
  const shown = input.isShowingOthers
    ? suggestionList([...ranked, ...others], touchedRows)
    : suggestions;
  // The next period's own start, not the day after this one's end: with a pay
  // day of 31, February ends on the 28th in one helper and March starts on it.
  const current = periodIndex(
    getBudgetPeriodForDate(input.today, input.payDayOfMonth),
  );
  const startOf = (index: number) => {
    const { month, year } = periodFromIndex(index);
    return getBudgetPeriodDates(month, year, input.payDayOfMonth).startDate;
  };
  // On that 28th, pay day itself, the next period starts today: wait for the one after.
  const following = startOf(current + 1);
  const nextStart =
    differenceInCalendarDays(following, input.today) > 0
      ? following
      : startOf(current + 2);
  const { realizedBefore } = input;
  const hasRealizedMoved =
    realizedBefore !== null &&
    moneyDifference(realizedBefore, input.realizedBalance) !== 0;
  return {
    onAccounts: breakdown.bank,
    deductions: breakdown.deductions,
    forBudget: breakdown.forBudget,
    compared,
    comparedBefore,
    realized: input.realizedBalance,
    realizedBefore: hasRealizedMoved ? realizedBefore : null,
    hasSaving: suggestions.some((row) => row.kind === 'saving'),
    isShowingOthers: input.isShowingOthers,
    found:
      comparedBefore === null
        ? 0
        : gapClosedByChecks({
            onAccounts: breakdown.bank,
            comparedBefore,
            compared,
          }),
    gap,
    period: input.period,
    gapMatches: gapMatchingAccounts(
      gap,
      input.offered,
      input.chosen.map(({ id }) => id),
    ),
    screen: comparisonScreen({
      gap,
      candidateCount: suggestions.filter((row) => !row.checked).length,
      dismissed: input.isDismissed,
      onList: input.isOnList,
      salaryMaybeEarly: isSalaryMaybeEarly({
        gap,
        payDayOfMonth: input.payDayOfMonth,
        // Today counted: the 23rd with the next period on the 25th leaves 2 days.
        daysUntilNextPeriod: differenceInCalendarDays(nextStart, input.today),
      }),
    }),
    suggestions: shown,
    othersCount:
      toCheckIds.size - shown.filter((row) => toCheckIds.has(row.id)).length,
    note: availableAfterNote(input.available, gap),
    matched: matchedBreakdown({
      available: input.available,
      compared: input.realizedBalance,
    }),
    nextPayDay: nextStart.getDate(),
  };
}

/** The body of step 2: verdict, the two figures and the screen; the dialog's footer carries its actions. */
@Component({
  selector: 'pulpe-reconcile-compare-step',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    NgTemplateOutlet,
    TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let view = comparison();
    <p class="m-0 mt-3 text-sm text-on-surface-variant">
      {{ 'currentMonth.reconcile.compare.stepLabel' | transloco }}
    </p>
    <h3
      #heading
      tabindex="-1"
      class="step-heading m-0 mb-5 text-headline-small font-bold text-balance text-on-surface tabular-nums focus:outline-none"
      aria-live="polite"
      aria-atomic="true"
      data-testid="reconcile-step-heading"
    >
      @if (view.gap === 0) {
        {{ 'currentMonth.reconcile.compare.matched' | transloco }}
      } @else {
        <!-- Masked: the amount only, so « Masquer les montants » keeps the words readable. -->
        @let sentence =
          (
            (view.gap < 0
              ? 'currentMonth.reconcile.compare.less'
              : 'currentMonth.reconcile.compare.more'
            ) | transloco: { amount: AMOUNT_SLOT }
          ).split(AMOUNT_SLOT);
        {{ sentence[0]
        }}<span class="ph-no-capture">{{ money(abs(view.gap)) }}</span
        >{{ sentence[1] }}
      }
    </h3>

    @if (view.screen === 'matched') {
      <div class="flex flex-col items-center gap-4">
        <!-- mat-icon's own color wins over a utility on it: the wrapper carries it. -->
        <div
          class="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary"
          aria-hidden="true"
        >
          <mat-icon class="icon-filled size-9! text-[36px]!"
            >check_circle</mat-icon
          >
        </div>
        <dl
          class="m-0 grid w-full gap-3 rounded-(--pulpe-surface-radius-panel) bg-surface-container-low p-4 tabular-nums"
          data-testid="reconcile-matched"
        >
          <!-- The figure the lines below start from, so the sum can be redone by heart. -->
          @if (view.deductions.length > 0) {
            <ng-container *ngTemplateOutlet="bankLines" />
          } @else {
            <div class="flex items-baseline justify-between gap-4">
              <dt class="text-on-surface-variant">
                {{ 'currentMonth.reconcile.compare.onAccounts' | transloco }}
              </dt>
              <dd class="ph-no-capture m-0 whitespace-nowrap">
                {{ money(view.onAccounts) }}
              </dd>
            </div>
          }
          @if (view.matched.stillPlanned !== 0) {
            <div class="flex items-baseline justify-between gap-4">
              <dt class="text-on-surface-variant">
                {{
                  (view.matched.stillPlanned < 0
                    ? 'currentMonth.reconcile.compare.stillPlanned'
                    : 'currentMonth.reconcile.compare.stillToReceive'
                  ) | transloco
                }}
              </dt>
              <dd class="ph-no-capture m-0 whitespace-nowrap">
                {{ signed(view.matched.stillPlanned) }}
              </dd>
            </div>
          }
          <div
            class="flex items-baseline justify-between gap-4 border-t border-outline-variant pt-3 font-semibold"
          >
            <dt>{{ 'currentMonth.reconcile.compare.toSpend' | transloco }}</dt>
            <!-- Green only when something is left: an overspent month is no good news. -->
            <dd
              class="ph-no-capture m-0 whitespace-nowrap"
              [class.text-primary]="view.matched.remaining >= 0"
              [class.text-on-surface]="view.matched.remaining < 0"
              data-testid="reconcile-to-spend"
            >
              {{ money(view.matched.remaining) }}
            </dd>
          </div>
        </dl>
      </div>
    } @else {
      <dl
        class="m-0 mb-5 grid gap-2 rounded-(--pulpe-surface-radius-panel) bg-surface-container-low p-4 tabular-nums"
        data-testid="reconcile-figures"
      >
        @if (view.deductions.length > 0) {
          <ng-container *ngTemplateOutlet="bankLines" />
        } @else {
          <div class="flex items-baseline justify-between gap-4">
            <dt class="text-on-surface-variant">
              {{ 'currentMonth.reconcile.compare.onAccounts' | transloco }}
            </dt>
            <dd class="ph-no-capture m-0 font-semibold whitespace-nowrap">
              {{ money(view.onAccounts) }}
            </dd>
          </div>
        }
        <div class="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4">
          <dt class="text-on-surface-variant">
            {{ 'currentMonth.reconcile.compare.inPulpe' | transloco }}
          </dt>
          <dd class="m-0 flex flex-col items-end">
            <!-- Seen above the figure, heard after it: « 990.00 au lieu de 1 050.00 ». -->
            @if (view.realizedBefore !== null) {
              <s
                class="ph-no-capture whitespace-nowrap text-on-surface-variant"
                aria-hidden="true"
                data-testid="reconcile-compared-before"
                >{{ money(view.realizedBefore) }}</s
              >
            }
            <span
              class="ph-no-capture font-semibold whitespace-nowrap"
              data-testid="reconcile-compared"
              >{{ money(view.realized) }}</span
            >
            @if (view.realizedBefore !== null) {
              @let instead =
                (
                  'currentMonth.reconcile.compare.instead'
                  | transloco: { amount: AMOUNT_SLOT }
                ).split(AMOUNT_SLOT);
              <span class="sr-only" data-testid="reconcile-compared-instead"
                >{{ instead[0]
                }}<span class="ph-no-capture">{{
                  money(view.realizedBefore)
                }}</span
                >{{ instead[1] }}</span
              >
            }
          </dd>
        </div>
        <!-- As on iOS: nothing found, no line. -->
        @if (view.found > 0) {
          <div
            class="mt-2 flex items-center gap-3"
            data-testid="reconcile-found"
          >
            <mat-progress-bar
              class="flex-1"
              mode="determinate"
              [value]="foundPercent()"
              aria-hidden="true"
            />
            @let found =
              (
                'currentMonth.reconcile.compare.found'
                | transloco: { amount: AMOUNT_SLOT }
              ).split(AMOUNT_SLOT);
            <span class="text-sm whitespace-nowrap text-primary"
              >{{ found[0]
              }}<span class="ph-no-capture">{{ money(view.found) }}</span
              >{{ found[1] }}</span
            >
          </div>
        }
      </dl>

      @for (match of view.gapMatches; track match.id) {
        <div
          class="mb-4 flex items-center justify-between gap-3 text-body-medium"
          data-testid="reconcile-gap-match"
        >
          <span
            class="ph-no-capture text-pretty"
            [id]="'gap-match-' + match.id"
            >{{
              (balanceRows() > 1
                ? 'currentMonth.reconcile.compare.gapMatchesMany'
                : 'currentMonth.reconcile.compare.gapMatchesOne'
              )
                | transloco
                  : { name: match.name, amount: money(match.latestValue) }
            }}</span
          >
          <button
            matButton
            type="button"
            class="shrink-0"
            [disabled]="isBusy()"
            [attr.aria-describedby]="'gap-match-' + match.id"
            (click)="take(match.id)"
            data-testid="reconcile-gap-match-button"
          >
            {{ 'currentMonth.reconcile.compare.gapMatchesTake' | transloco }}
          </button>
        </div>
      }

      @switch (view.screen) {
        @case ('suggestions') {
          <!-- At gap 0 the list only stays for unchecking: asking for more checks would contradict « Pareil des deux côtés ».
               Once the others are listed, every nature shows: a lead naming one would be wrong. -->
          @if (view.gap !== 0 && !view.isShowingOthers) {
            <p
              class="m-0 mb-3 text-body-medium text-pretty"
              data-testid="reconcile-suggestions-lead"
            >
              {{
                (view.gap > 0
                  ? 'currentMonth.reconcile.compare.leadIncome'
                  : hasOwe()
                    ? 'currentMonth.reconcile.compare.leadCard'
                    : view.hasSaving
                      ? 'currentMonth.reconcile.compare.leadExpenseSaving'
                      : 'currentMonth.reconcile.compare.leadExpense'
                ) | transloco
              }}
            </p>
          }
          <ul
            class="m-0 list-none overflow-hidden rounded-(--pulpe-surface-radius-panel) bg-surface-container-low p-0"
          >
            @for (row of view.suggestions; track row.id) {
              <li class="border-b border-outline-variant last:border-b-0">
                <button
                  #suggestion
                  type="button"
                  role="checkbox"
                  class="flex min-h-16 w-full cursor-pointer items-center gap-3 px-4 py-2 text-left text-on-surface hover:bg-surface-container-high focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-disabled:cursor-default"
                  [attr.aria-checked]="row.checked"
                  [attr.aria-disabled]="isBusy()"
                  (click)="pick(row)"
                  data-testid="reconcile-suggestion"
                >
                  <span
                    class="flex shrink-0"
                    [class.text-primary]="row.checked"
                    [class.text-on-surface-variant]="!row.checked"
                    aria-hidden="true"
                  >
                    <mat-icon [class.icon-filled]="row.checked">{{
                      row.checked ? 'check_circle' : 'radio_button_unchecked'
                    }}</mat-icon>
                  </span>
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span
                      class="ph-no-capture line-clamp-2 break-words text-body-large"
                      >{{
                        row.month
                          ? ('currentMonth.reconcile.compare.earlierRow'
                            | transloco
                              : {
                                  name: row.name,
                                  month: monthLabel(row.month, view.period),
                                })
                          : row.name
                      }}</span
                    >
                    <span
                      class="text-body-small text-on-surface-variant"
                      data-testid="reconcile-suggestion-detail"
                      >{{
                        row.date !== null
                          ? dayMonth(row.date)
                          : row.month
                            ? ''
                            : ('currentMonth.reconcile.compare.plannedThisMonth'
                              | transloco)
                      }}</span
                    >
                  </span>
                  <span
                    class="ph-no-capture shrink-0 rounded-corner-small px-2 py-0.5 font-semibold whitespace-nowrap tabular-nums"
                    [class]="
                      row.settles && !row.checked
                        ? 'bg-primary-container text-on-primary-container'
                        : ''
                    "
                    data-testid="reconcile-suggestion-amount"
                    >{{ money(row.amount) }}</span
                  >
                </button>
              </li>
            }
          </ul>
          @if (view.othersCount > 0) {
            <button
              matButton
              type="button"
              class="mt-2 -ml-3"
              (click)="showOthers()"
              data-testid="reconcile-view-items-button"
            >
              {{
                (view.othersCount === 1
                  ? 'currentMonth.reconcile.compare.othersOne'
                  : 'currentMonth.reconcile.compare.othersMany'
                ) | transloco: { count: view.othersCount }
              }}
            </button>
          }
          @let owe = oweTotal();
          @if (owe !== null) {
            <div
              class="mt-4 flex flex-col items-start gap-2 rounded-(--pulpe-surface-radius-panel) bg-surface-container-low p-4"
              data-testid="reconcile-owe-box"
            >
              <p class="m-0 text-body-medium">
                {{ 'currentMonth.reconcile.compare.oweQuestion' | transloco }}
              </p>
              <button
                matButton="outlined"
                type="button"
                [disabled]="isBusy()"
                (click)="removeOwe.emit()"
                data-testid="reconcile-remove-owe-button"
              >
                <!-- One inline run: the button lays its children out in flex,
                     which would drop the space before the amount. -->
                @let removeLabel =
                  (
                    'currentMonth.reconcile.compare.removeOwe'
                    | transloco: { amount: AMOUNT_SLOT }
                  ).split(AMOUNT_SLOT);
                <span
                  >{{ removeLabel[0]
                  }}<span class="ph-no-capture">{{ money(owe) }}</span
                  >{{ removeLabel[1] }}</span
                >
              </button>
            </div>
          }
        }
        @case ('smallGap') {
          <div
            class="flex flex-col gap-3 rounded-(--pulpe-surface-radius-panel) bg-surface-container-low p-4"
            data-testid="reconcile-small-gap"
          >
            <p class="m-0 text-body-large font-medium">
              {{
                'currentMonth.reconcile.compare.smallGapQuestion' | transloco
              }}
            </p>
            <p
              class="m-0 rounded-corner-medium bg-surface-container-lowest px-3 py-2 text-body-medium text-on-surface-variant tabular-nums"
            >
              {{
                'currentMonth.reconcile.compare.smallGapSample'
                  | transloco: sample(view.gap)
              }}
            </p>
          </div>
        }
        @case ('salaryEarly') {
          <div
            class="flex flex-col gap-1 rounded-(--pulpe-surface-radius-panel) bg-surface-container-low p-4"
            data-testid="reconcile-salary-early"
          >
            <p class="m-0 text-body-large font-medium">
              {{ 'currentMonth.reconcile.compare.salaryQuestion' | transloco }}
            </p>
            <p class="m-0 text-body-medium text-on-surface-variant">
              {{
                'currentMonth.reconcile.compare.salaryComeBack'
                  | transloco: { day: view.nextPayDay }
              }}
            </p>
          </div>
        }
        @default {
          @if (view.screen === 'moreOnAccounts' && !hasOwe()) {
            <div
              class="mb-3 flex gap-3 rounded-(--pulpe-surface-radius-panel) bg-tertiary-container p-4 text-on-tertiary-container"
              data-testid="reconcile-card-question"
            >
              <mat-icon class="shrink-0" aria-hidden="true"
                >credit_card</mat-icon
              >
              <div class="flex flex-col items-start gap-2">
                <p class="m-0 text-body-medium">
                  {{
                    'currentMonth.reconcile.compare.cardQuestion' | transloco
                  }}
                </p>
                <button
                  matButton="outlined"
                  type="button"
                  [disabled]="isBusy()"
                  (click)="addOwe.emit()"
                  data-testid="reconcile-card-owe-button"
                >
                  {{ 'currentMonth.reconcile.accounts.addOwe' | transloco }}
                </button>
              </div>
            </div>
          }
          @let question =
            (
              'currentMonth.reconcile.compare.largeGapQuestion'
              | transloco: { amount: AMOUNT_SLOT }
            ).split(AMOUNT_SLOT);
          <p
            class="m-0 rounded-(--pulpe-surface-radius-panel) bg-surface-container-low p-4 text-body-large font-medium text-pretty"
            data-testid="reconcile-large-gap"
          >
            {{ question[0]
            }}<span class="ph-no-capture whitespace-nowrap">{{
              signed(view.gap)
            }}</span
            >{{ question[1] }}
          </p>
        }
      }
    }

    <!-- « À la banque », what each chosen separated account holds, « Pour ton budget »: the sum redone by heart. -->
    <ng-template #bankLines>
      <div class="flex items-baseline justify-between gap-4">
        <dt class="text-on-surface-variant">
          {{ 'currentMonth.reconcile.compare.atBank' | transloco }}
        </dt>
        <dd
          class="ph-no-capture m-0 whitespace-nowrap"
          data-testid="reconcile-at-bank"
        >
          {{ money(view.onAccounts) }}
        </dd>
      </div>
      @for (deduction of view.deductions; track deduction.accountId) {
        @let dont =
          (
            'currentMonth.reconcile.compare.separatedLine'
            | transloco: { name: AMOUNT_SLOT }
          ).split(AMOUNT_SLOT);
        <div class="flex items-baseline justify-between gap-4">
          <dt class="text-on-surface-variant">
            {{ dont[0] }}<span class="ph-no-capture">{{ deduction.name }}</span
            >{{ dont[1] }}
          </dt>
          <dd
            class="ph-no-capture m-0 whitespace-nowrap"
            data-testid="reconcile-deduction"
          >
            {{ signed(-deduction.value) }}
          </dd>
        </div>
      }
      <div class="flex items-baseline justify-between gap-4 font-semibold">
        <dt>{{ 'currentMonth.reconcile.compare.forBudget' | transloco }}</dt>
        <dd
          class="ph-no-capture m-0 whitespace-nowrap"
          data-testid="reconcile-for-budget"
        >
          {{ money(view.forBudget) }}
        </dd>
      </div>
    </ng-template>
  `,
})
export class ReconcileCompareStep {
  readonly #numberLocale = computed(
    () => CURRENCY_CONFIG[this.currency()].numberLocale,
  );
  readonly #locale = inject(LOCALE_ID);
  readonly #injector = inject(Injector);
  readonly #dayMonth = new Intl.DateTimeFormat(this.#locale, {
    day: 'numeric',
    month: 'short',
  });

  readonly comparison = input.required<Comparison>();
  readonly currency = input.required<SupportedCurrency>();
  /** « Pointe les achats faits avec ta carte » instead of « dépenses ». */
  readonly hasOwe = input.required<boolean>();
  /** What the « Je dois » rows total, when removing them is offered. */
  readonly oweTotal = input<number | null>(null);
  /** How many balances were typed: « sur ce compte » for one, « sur un de ces comptes » for several. */
  readonly balanceRows = input(1);
  readonly checkingId = input<string | null>(null);
  readonly isBusy = input(false);

  readonly check = output<SuggestionRow>();
  readonly uncheck = output<SuggestionRow>();
  /** « Oui, le retirer »: the separated account whose money is on the compared account. */
  readonly takeGapMatch = output<string>();
  readonly removeOwe = output<void>();
  readonly viewOthers = output<void>();
  /** Back to step 1 with a new « Je dois » row. */
  readonly addOwe = output<void>();

  private readonly heading =
    viewChild.required<ElementRef<HTMLElement>>('heading');
  // The button leaves with the match: the heading takes the focus, as after a pick.
  protected take(id: string): void {
    this.takeGapMatch.emit(id);
    this.heading().nativeElement.focus();
  }

  private readonly suggestionRows =
    viewChildren<ElementRef<HTMLElement>>('suggestion');
  // The button leaves once pressed: the focus goes to the first row it added.
  protected showOthers(): void {
    const firstAdded = this.suggestionRows().length;
    this.viewOthers.emit();
    afterNextRender(
      () => this.suggestionRows()[firstAdded]?.nativeElement.focus(),
      { injector: this.#injector },
    );
  }

  // aria-disabled keeps the focus on the row: a disabled button would lose it.
  protected pick(row: SuggestionRow): void {
    if (this.isBusy()) return;
    (row.checked ? this.uncheck : this.check).emit(row);
  }

  protected readonly AMOUNT_SLOT = AMOUNT_SLOT;

  // How far the checks of this comparison went toward the accounts.
  protected readonly foundPercent = computed(() => {
    const { onAccounts, comparedBefore, found } = this.comparison();
    if (comparedBefore === null || found === 0) return 0;
    return Math.min(100, (found / Math.abs(onAccounts - comparedBefore)) * 100);
  });

  protected abs(value: number): number {
    return Math.abs(value);
  }

  protected money(value: number): string {
    return money(value, this.currency());
  }

  protected signed(value: number): string {
    return `${value < 0 ? '−' : '+'}${this.money(Math.abs(value))}`;
  }

  // « octobre », and « octobre 2025 » when the year is not the compared month's.
  protected monthLabel(
    { month, year }: { month: number; year: number },
    period: { year: number },
  ): string {
    const name = new Intl.DateTimeFormat(this.#locale, {
      month: 'long',
    }).format(new Date(year, month - 1, 1));
    return year === period.year ? name : `${name} ${year}`;
  }

  protected dayMonth(date: string): string {
    return this.#dayMonth.format(new Date(date));
  }

  // A café paid 3.80 and noted 3.00 (or the reverse): bare figures, like the guide's.
  protected sample(gap: number): { paid: string; noted: string } {
    const [paid, noted] = gap < 0 ? [3.8, 3] : [3, 3.8];
    const format = (value: number) =>
      formatAmountNumber(value, this.#numberLocale());
    return { paid: format(paid), noted: format(noted) };
  }
}
