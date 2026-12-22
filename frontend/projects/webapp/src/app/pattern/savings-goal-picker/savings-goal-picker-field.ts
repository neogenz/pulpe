import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslocoPipe } from '@jsverse/transloco';
import { filter, map } from 'rxjs';
import { cachedResource } from 'ngx-ziflux';
import { formatDate } from 'date-fns';
import {
  getBudgetPeriodForDate,
  moneyDifference,
  parseIsoDateLocal,
  periodIndex,
  type BudgetPeriod,
} from 'pulpe-shared';

import type { SavingsGoalProgress } from 'pulpe-shared';

import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import { AppCurrencyPipe } from '@core/currency';
import { UserSettingsStore } from '@core/user-settings';
import { dateFnsLocaleFor } from '@core/locale';

/**
 * Reusable "Objectif" picker.
 *
 * Three modes, deliberately distinct:
 * - `link` (default) — the 3 CA26 saving-line surfaces: which goal a saving
 *   forecast contributes to. Money goes IN.
 * - `withdrawal` (PUL-329) — which goal funds an income. Money goes OUT, so the
 *   list is restricted to goals with a positive balance and the field shows what
 *   is left after the withdrawal.
 * - `plannedWithdrawal` (PUL-329 v2) — which goal a FORECAST income will be
 *   taken from. Nothing leaves the pot yet, so the list is NOT restricted to
 *   today's funded goals and an insufficient balance only warns: the money has
 *   months to arrive. The preview reads the projection of the budget's own
 *   period, not the balance of the day.
 *
 * Value-based (not a Signal-Forms field): the caller passes the current
 * `savingsGoalId` via `[value]` and reacts to `(valueChanged)`. In `link` mode a
 * first option maps to `null` ("Aucun objectif"); in `withdrawal` mode the
 * choice is required, so there is no such option.
 *
 * PUL-313 — when the caller supplies the budget's period, goals whose deadline
 * falls before it are listed but disabled: the `enforce_savings_goal_line_link`
 * trigger would reject the link. Listed, not hidden — a goal that silently
 * disappears is unexplainable. Template lines carry no period and stay
 * unfiltered; the trigger only bounds `budget_line`. Withdrawal callers supply
 * no period either: taking money out of a goal is not bound by its deadline.
 */
@Component({
  selector: 'pulpe-savings-goal-picker-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  imports: [
    MatFormFieldModule,
    MatSelectModule,
    MatButtonModule,
    MatProgressSpinnerModule,
    TranslocoPipe,
    AppCurrencyPipe,
  ],
  template: `
    @if (isLoading()) {
      <div
        class="flex items-center gap-2 py-2 text-body-small text-on-surface-variant"
        role="status"
        data-testid="savings-goal-picker-loading"
      >
        <mat-progress-spinner mode="indeterminate" [diameter]="20" />
        {{ 'common.loading' | transloco }}
      </div>
    } @else if (error()) {
      <div
        class="flex items-center justify-between gap-3 py-2 text-body-small text-error"
        role="alert"
        data-testid="savings-goal-picker-error"
      >
        <span>{{ 'savingsGoals.loadError' | transloco }}</span>
        <button
          matButton="text"
          type="button"
          (click)="reloadGoals()"
          data-testid="savings-goal-picker-retry"
        >
          {{ 'common.retry' | transloco }}
        </button>
      </div>
    } @else if (mode() === 'withdrawal') {
      <mat-form-field
        appearance="outline"
        subscriptSizing="dynamic"
        class="w-full"
      >
        <mat-label>{{
          'savingsGoals.withdrawalSourceLabel' | transloco
        }}</mat-label>
        <mat-select
          required
          [value]="value()"
          (selectionChange)="valueChanged.emit($event.value)"
          data-testid="savings-goal-withdrawal-select"
        >
          <mat-select-trigger>
            <span class="ph-no-capture amounts-visible">{{
              selectedOption()?.name
            }}</span>
            @if (selectedOption(); as option) {
              <span class="ph-no-capture text-on-surface-variant">
                ·
                {{ option.availableAmount | appCurrency: option.currency }}
              </span>
            }
          </mat-select-trigger>
          @for (option of withdrawalOptions(); track option.goalId) {
            <mat-option [value]="option.goalId">
              <span class="ph-no-capture amounts-visible">{{
                option.name
              }}</span>
              <span class="ph-no-capture text-on-surface-variant">
                ·
                {{ option.availableAmount | appCurrency: option.currency }}
              </span>
            </mat-option>
          }
        </mat-select>
      </mat-form-field>
      @if (withdrawalOptions().length === 0) {
        <p
          class="mt-1 text-body-small text-on-surface-variant"
          data-testid="savings-goal-withdrawal-empty"
        >
          {{ 'savingsGoals.withdrawalNoFundedGoal' | transloco }}
        </p>
      } @else if (selectedOption(); as option) {
        <p
          class="mt-1 text-body-small text-on-surface-variant ph-no-capture"
          data-testid="savings-goal-withdrawal-preview"
        >
          {{ option.name }} ·
          {{ option.availableAmount | appCurrency: option.currency }}
          →
          {{ remainingAmount() | appCurrency: option.currency }}
        </p>
        @if (hasInsufficientBalance()) {
          <p
            class="mt-1 text-body-small text-error"
            role="alert"
            data-testid="savings-goal-withdrawal-insufficient"
          >
            {{ 'savingsGoals.withdrawalInsufficient' | transloco }}
          </p>
        } @else if (option.status === 'COMPLETED') {
          <p
            class="mt-1 text-body-small text-on-surface-variant"
            data-testid="savings-goal-withdrawal-completed-note"
          >
            {{ 'savingsGoals.withdrawalCompletedNote' | transloco }}
          </p>
        }
      } @else {
        <!--
          Des objectifs sont proposés, aucun n'est retenu : le bouton d'envoi
          est grisé et c'était le seul état bloqué qui n'en disait pas la
          raison. Couvre aussi l'identifiant absent de la liste rechargée.
        -->
        <p
          class="mt-1 text-body-small text-on-surface-variant"
          data-testid="savings-goal-withdrawal-required"
        >
          {{ 'savingsGoals.withdrawalPickRequired' | transloco }}
        </p>
      }
    } @else if (mode() === 'plannedWithdrawal') {
      <mat-form-field
        appearance="outline"
        subscriptSizing="dynamic"
        class="w-full"
      >
        <mat-label>{{
          'savingsGoals.withdrawalSourceLabel' | transloco
        }}</mat-label>
        <mat-select
          required
          [value]="value()"
          (selectionChange)="valueChanged.emit($event.value)"
          data-testid="savings-goal-planned-withdrawal-select"
        >
          <mat-select-trigger class="ph-no-capture amounts-visible">{{
            selectedGoalName()
          }}</mat-select-trigger>
          @for (goal of goals(); track goal.id) {
            <mat-option [value]="goal.id">
              <span class="ph-no-capture amounts-visible">{{ goal.name }}</span>
            </mat-option>
          }
        </mat-select>
      </mat-form-field>
      @if (goals().length === 0) {
        <p
          class="mt-1 text-body-small text-on-surface-variant"
          data-testid="savings-goal-picker-empty"
        >
          {{ 'savingsGoals.pickerEmpty' | transloco }}
        </p>
      } @else if (plannedPreview(); as preview) {
        <p
          class="mt-1 text-body-small text-on-surface-variant ph-no-capture"
          data-testid="savings-goal-planned-withdrawal-preview"
        >
          {{ 'savingsGoals.plannedWithdrawalProjection' | transloco }} ·
          {{ preview.before | appCurrency: currency() }}
          →
          {{ preview.after | appCurrency: currency() }}
        </p>
        @if (hasInsufficientProjection()) {
          <p
            class="mt-1 text-body-small text-on-surface-variant"
            data-testid="savings-goal-planned-withdrawal-warning"
          >
            {{ 'savingsGoals.plannedWithdrawalOverProjection' | transloco }}
          </p>
        }
      } @else if (value() !== null) {
        <p
          class="mt-1 text-body-small text-on-surface-variant"
          data-testid="savings-goal-planned-withdrawal-loading"
        >
          {{ 'common.loading' | transloco }}
        </p>
      }
      <p
        class="mt-1 text-body-small text-on-surface-variant"
        data-testid="savings-goal-planned-withdrawal-note"
      >
        {{ 'savingsGoals.plannedWithdrawalNote' | transloco }}
      </p>
    } @else {
      <mat-form-field
        appearance="outline"
        subscriptSizing="dynamic"
        class="w-full"
      >
        <mat-label>{{ 'savingsGoals.pickerLabel' | transloco }}</mat-label>
        <mat-select
          [value]="value()"
          (selectionChange)="onSelectionChange($event.value)"
          data-testid="savings-goal-picker-select"
        >
          <mat-select-trigger>
            <span class="ph-no-capture amounts-visible">{{
              selectedGoalName()
            }}</span>
            @if (selectedDeadlineLabel(); as deadline) {
              {{
                'savingsGoals.pickerOutsideHorizon'
                  | transloco: { month: deadline }
              }}
            }
          </mat-select-trigger>
          <mat-option [value]="null">{{
            'savingsGoals.pickerNone' | transloco
          }}</mat-option>
          @for (option of goalOptions(); track option.id) {
            <mat-option
              [value]="option.id"
              [disabled]="option.deadlineLabel !== null"
              [attr.data-testid]="'savings-goal-picker-option-' + option.id"
            >
              <span class="ph-no-capture amounts-visible">{{
                option.name
              }}</span>
              @if (option.deadlineLabel; as deadline) {
                <span class="block text-body-small text-on-surface-variant">
                  {{
                    'savingsGoals.pickerOutsideHorizon'
                      | transloco: { month: deadline }
                  }}
                </span>
              }
            </mat-option>
          }
        </mat-select>
      </mat-form-field>
      @if (goals().length === 0) {
        <p
          class="mt-1 text-body-small text-on-surface-variant"
          data-testid="savings-goal-picker-empty"
        >
          {{ 'savingsGoals.pickerEmpty' | transloco }}
        </p>
      }
    }
  `,
})
export class SavingsGoalPickerField {
  readonly value = input<string | null>(null);
  /** Budget period the line will live in. Omitted on template lines. */
  readonly budgetPeriod = input<BudgetPeriod | null>(null);
  readonly valueChanged = output<string | null>();
  readonly mode = input<'link' | 'withdrawal' | 'plannedWithdrawal'>('link');
  /**
   * Withdrawal mode only: the amount actually taken out, already converted into
   * the account currency (RG-009). The original typed amount would compare a
   * foreign-currency figure against a balance held in the account currency.
   */
  readonly withdrawalAmount = input<number | null>(null);

  readonly #api = inject(SavingsGoalApi);
  readonly #settings = inject(UserSettingsStore);

  protected readonly currency = this.#settings.currency;

  // Shares the SavingsGoalApi DataCache (key ['savings-goals','list']) with
  // SavingsGoalStore: dedups the fetch across pickers/list and picks up store
  // invalidations.
  readonly #goalsResource = cachedResource({
    cache: this.#api.cache,
    cacheKey: ['savings-goals', 'list'],
    params: () => (this.mode() === 'withdrawal' ? undefined : {}),
    loader: () => this.#api.getAll$().pipe(map((r) => r.data ?? [])),
  });

  // Planned mode only: the projection of the picked goal, shared with the
  // savings-goals feature under the same cache key so a mutation there
  // refreshes this preview too.
  readonly #plannedProgressResource = cachedResource<
    SavingsGoalProgress,
    { goalId: string }
  >({
    cache: this.#api.cache,
    cacheKey: (params) => ['savings-goals', 'progress', params.goalId],
    params: () => {
      const goalId = this.value();
      if (this.mode() !== 'plannedWithdrawal' || !goalId) return undefined;
      return { goalId };
    },
    loader: ({ params }) =>
      this.#api.getProgress$(params.goalId).pipe(map((r) => r.data)),
  });

  // Server-filtered: only goals with a positive confirmed balance, whatever
  // their status. The client never rebuilds that eligibility.
  readonly #withdrawalOptionsResource = cachedResource({
    cache: this.#api.cache,
    cacheKey: ['savings-goals', 'withdrawal-options'],
    params: () => (this.mode() === 'withdrawal' ? {} : undefined),
    loader: () => this.#api.getWithdrawalOptions$().pipe(map((r) => r.data)),
  });

  protected readonly goals = computed(() => this.#goalsResource.value() ?? []);
  protected readonly selectedGoalName = computed(
    () => this.goals().find((goal) => goal.id === this.value())?.name,
  );
  protected readonly withdrawalOptions = computed(
    () => this.#withdrawalOptionsResource.value() ?? [],
  );

  protected readonly selectedOption = computed(
    () =>
      this.withdrawalOptions().find(
        (option) => option.goalId === this.value(),
      ) ?? null,
  );

  protected readonly remainingAmount = computed(() => {
    const option = this.selectedOption();
    if (!option) return 0;
    return moneyDifference(
      option.availableAmount,
      this.withdrawalAmount() ?? 0,
    );
  });

  // Même écart monétaire que le serveur : plafond, aperçu et validation parlent
  // du même centime, y compris quand une somme flottante arrive à 149.999.
  readonly hasInsufficientBalance = computed(() => this.remainingAmount() < 0);

  /**
   * Planned mode: what the pot is expected to hold at the budget's own period,
   * and what the announcement would leave. The projection, not today's balance
   * — a retrait planned for August is judged on August. Falls back to the
   * confirmed balance when the plan carries no row up to that period (an
   * undated goal, or a budget before the plan window).
   */
  protected readonly plannedPreview = computed<{
    before: number;
    after: number;
  } | null>(() => {
    const progress = this.#plannedProgressResource.value();
    if (!progress) return null;
    const period = this.budgetPeriod();
    const upToPeriod = period
      ? progress.months.filter(
          (month) =>
            periodIndex(month) <= periodIndex(period) &&
            month.projectedCumulative !== undefined,
        )
      : [];
    const before = moneyDifference(
      upToPeriod[upToPeriod.length - 1]?.projectedCumulative ??
        progress.confirmed,
      0,
    );
    return {
      before,
      after: moneyDifference(before, this.withdrawalAmount() ?? 0),
    };
  });

  /**
   * Informative only: a projection is a forecast, and money may still arrive
   * before the announced month. The real withdrawal keeps its hard block.
   */
  protected readonly hasInsufficientProjection = computed(() => {
    const preview = this.plannedPreview();
    return preview !== null && preview.after < 0;
  });

  /**
   * Withdrawal mode: the selection cannot be committed yet — options are still
   * loading or failed, the converted amount is not resolved, or the amount is
   * over the balance. The backend stays the authority; this only spares the user
   * a round-trip.
   *
   * Planned mode stops at « un objectif est choisi » : the amount is a forecast,
   * so neither an unresolved conversion nor an over-projection blocks it.
   */
  readonly isWithdrawalBlocked = computed(() => {
    if (this.mode() === 'link') return false;
    if (this.isLoading() || this.error()) return true;
    if (this.value() === null) return true;
    if (this.mode() === 'plannedWithdrawal') return false;
    if (this.selectedOption() === null) return true;
    return this.withdrawalAmount() === null || this.hasInsufficientBalance();
  });

  protected readonly isLoading = computed(() =>
    this.mode() === 'withdrawal'
      ? this.#withdrawalOptionsResource.isInitialLoading()
      : this.#goalsResource.isInitialLoading(),
  );
  protected readonly error = computed(() =>
    this.mode() === 'withdrawal'
      ? this.#withdrawalOptionsResource.error()
      : this.#goalsResource.error(),
  );

  /**
   * `deadlineLabel` is non-null exactly when the goal is out of horizon: it
   * both disables the option and names the month that puts it out of reach.
   * Mirrors the trigger's own arithmetic via the shared period calculator —
   * an undated goal has no horizon, so it is never out of it.
   */
  protected readonly goalOptions = computed(() => {
    const period = this.budgetPeriod();
    const payDay = this.#settings.payDayOfMonth();
    const locale = dateFnsLocaleFor(
      this.#settings.locale(),
      this.#settings.currency(),
    );

    return this.goals().map((goal) => {
      if (!period || !goal.targetDate) {
        return { id: goal.id, name: goal.name, deadlineLabel: null };
      }
      const deadline = getBudgetPeriodForDate(
        parseIsoDateLocal(goal.targetDate),
        payDay,
      );
      const isOutsideHorizon = periodIndex(period) > periodIndex(deadline);
      return {
        id: goal.id,
        name: goal.name,
        deadlineLabel: isOutsideHorizon
          ? formatDate(
              new Date(deadline.year, deadline.month - 1, 1),
              'MMMM yyyy',
              { locale },
            )
          : null,
      };
    });
  });

  protected readonly selectedDeadlineLabel = computed(
    () =>
      this.goalOptions().find((option) => option.id === this.value())
        ?.deadlineLabel,
  );

  /**
   * Set once the user picks in THIS picker, as opposed to the link the caller
   * handed us. The distinction decides who may be auto-unlinked below.
   */
  readonly #pickedHere = signal(false);

  protected onSelectionChange(goalId: string | null): void {
    this.#pickedHere.set(true);
    this.valueChanged.emit(goalId);
  }

  /**
   * True when the selection must be withdrawn. Disabling the option is not
   * enough on its own: the caller can widen the period AFTER a goal was picked
   * (a spread range extended past the deadline), leaving a stale id that would
   * still submit. Reuses `goalOptions` — the very list the template disables
   * from — so nothing shown as unselectable can survive as a selection.
   *
   * The two reasons are NOT symmetric. A goal that vanished can never be saved
   * again, so it goes whoever chose it. A goal that is merely out of horizon
   * was legitimately linkable when the line was saved, and an edit surface
   * opens carrying it — dropping that on open would edit the user's data for
   * them, so only a pick made here is taken back.
   *
   * The raw resource value gates the whole thing: the option list collapses to
   * `[]` while loading or errored, and clearing on that would wipe a valid pick.
   */
  readonly #hasStaleSelection = computed(() => {
    // Planned mode lists every goal and never disables one: a retrait is not
    // bound by the deadline, so nothing there can go stale.
    if (this.mode() !== 'link') return false;
    if (
      this.#goalsResource.error() ||
      this.#goalsResource.value() === undefined
    )
      return false;
    const selectedId = this.value();
    if (selectedId === null) return false;
    const selected = this.goalOptions().find(
      (option) => option.id === selectedId,
    );
    if (!selected) return true;
    return selected.deadlineLabel !== null && this.#pickedHere();
  });

  constructor() {
    toObservable(this.#hasStaleSelection)
      .pipe(filter(Boolean), takeUntilDestroyed())
      .subscribe(() => this.valueChanged.emit(null));
  }

  protected reloadGoals(): void {
    if (this.mode() === 'withdrawal') {
      this.#withdrawalOptionsResource.reload();
      return;
    }
    this.#goalsResource.reload();
  }
}
