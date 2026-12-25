import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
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
import {
  formatAmount,
  formatAmountNumber,
  formatMonth,
  type Comparison,
  type SuggestionRow,
  type SupportedCurrency,
} from 'pulpe-shared';

import { MaskedText } from '@ui/amount/masked-text';

/** An amount and its currency never part across two lines, and a negative one takes the true minus of `signed`. */
export function money(value: number, currency: SupportedCurrency): string {
  return formatAmount(value, currency).replaceAll(' ', ' ').replace('-', '−');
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
    MaskedText,
  ],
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
        <pulpe-masked-text
          [key]="
            view.gap < 0
              ? 'currentMonth.reconcile.compare.less'
              : 'currentMonth.reconcile.compare.more'
          "
          [values]="{ amount: money(abs(view.gap)) }"
        />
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
              <pulpe-masked-text
                class="sr-only"
                key="currentMonth.reconcile.compare.instead"
                [values]="{ amount: money(view.realizedBefore) }"
                data-testid="reconcile-compared-instead"
              />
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
            <pulpe-masked-text
              class="text-sm whitespace-nowrap text-primary"
              key="currentMonth.reconcile.compare.found"
              [values]="{ amount: money(view.found) }"
            />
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
          @if (view.gap !== 0 && !isShowingOthers()) {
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
                  [attr.aria-checked]="row.isChecked"
                  [attr.aria-disabled]="isBusy()"
                  (click)="pick(row)"
                  data-testid="reconcile-suggestion"
                >
                  <span
                    class="flex shrink-0"
                    [class.text-primary]="row.isChecked"
                    [class.text-on-surface-variant]="!row.isChecked"
                    aria-hidden="true"
                  >
                    <mat-icon [class.icon-filled]="row.isChecked">{{
                      row.isChecked ? 'check_circle' : 'radio_button_unchecked'
                    }}</mat-icon>
                  </span>
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span
                      class="ph-no-capture line-clamp-2 break-words text-body-large"
                      >{{
                        row.earlier
                          ? ('currentMonth.reconcile.compare.earlierRow'
                            | transloco
                              : {
                                  name: row.name,
                                  month: monthLabel(row.earlier),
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
                          : row.earlier
                            ? ''
                            : ('currentMonth.reconcile.compare.plannedThisMonth'
                              | transloco)
                      }}</span
                    >
                  </span>
                  <span
                    class="ph-no-capture shrink-0 rounded-corner-small px-2 py-0.5 font-semibold whitespace-nowrap tabular-nums"
                    [class]="
                      row.settles && !row.isChecked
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
                <pulpe-masked-text
                  key="currentMonth.reconcile.compare.removeOwe"
                  [values]="{ amount: money(owe) }"
                />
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
          <p
            class="m-0 rounded-(--pulpe-surface-radius-panel) bg-surface-container-low p-4 text-body-large font-medium text-pretty"
            data-testid="reconcile-large-gap"
          >
            <pulpe-masked-text
              class="[&>span]:whitespace-nowrap"
              key="currentMonth.reconcile.compare.largeGapQuestion"
              [values]="{ amount: signed(view.gap) }"
            />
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
        <div class="flex items-baseline justify-between gap-4">
          <dt class="text-on-surface-variant">
            <pulpe-masked-text
              key="currentMonth.reconcile.compare.separatedLine"
              [values]="{ name: deduction.name }"
            />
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
  /** « Voir les autres » was pressed: the list holds every item still to check. */
  readonly isShowingOthers = input(false);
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
    (row.isChecked ? this.uncheck : this.check).emit(row);
  }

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
  protected monthLabel(earlier: NonNullable<SuggestionRow['earlier']>): string {
    return formatMonth(
      earlier,
      this.#locale,
      earlier.showsYear ? 'long-year' : 'long',
    );
  }

  protected dayMonth(date: string): string {
    return this.#dayMonth.format(new Date(date));
  }

  // A café paid 3.80 and noted 3.00 (or the reverse): bare figures, like the guide's.
  protected sample(gap: number): { paid: string; noted: string } {
    const [paid, noted] = gap < 0 ? [3.8, 3] : [3, 3.8];
    const format = (value: number) =>
      formatAmountNumber(value, this.currency());
    return { paid: format(paid), noted: format(noted) };
  }
}
