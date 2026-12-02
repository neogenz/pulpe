import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormField, form, minLength, required } from '@angular/forms/signals';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  accountChoices,
  FEATURE_FLAGS,
  splitTotalPreserving,
  type BudgetPeriod,
  type TransactionKind,
  type TransactionRecurrence,
} from 'pulpe-shared';

import {
  applyAmountValidators,
  AppCurrencyPipe,
  type AmountFormSlice,
  createAmountSlice,
  CurrencyConverterService,
  injectLiveConversionPreview,
  runFormSubmit,
  StaleRateNotifier,
} from '@core/currency';
import { PostHogService } from '@core/analytics/posthog';
import { Logger } from '@core/logging/logger';
import { UserSettingsStore } from '@core/user-settings';
import { dateFnsLocaleFor } from '@core/locale';
import { touchedFieldErrors } from '@core/validators';
import { AmountInput } from '@app/pattern/amount-input/amount-input';
import { TagPicker } from '@app/pattern/tag-picker/tag-picker';
import {
  injectKeptCounterpart,
  injectNetWorthResource,
} from '@core/asset/net-worth';
import {
  AccountPickerField,
  injectInitialAccountId,
} from '@app/pattern/account-picker/account-picker-field';
import { ExpenseSuggestion } from '@app/pattern/account-picker/expense-suggestion';
import { SavingsGoalPickerField } from '@app/pattern/savings-goal-picker/savings-goal-picker-field';
import {
  TransactionIconPipe,
  TransactionLabelPipe,
} from '@ui/transaction-display';
import { formatDate } from 'date-fns';

import {
  injectMovementEffect,
  MOVEMENT_EFFECT_BLOCK_ID,
  MovementEffectBlock,
} from '@app/pattern/movement-effect/movement-effect-block';
import { BudgetDetailsStore } from '../../store/budget-details-store';
import { budgetLineCreateFromFormSchema } from './dialog.schema';
import { budgetLineSpreadCreateFromFormSchema } from './spread.schema';
import {
  defaultSpreadEnd,
  enumerateMonths,
  MAX_SPREAD_MONTHS,
  monthKey,
  monthSpan,
  offsetMonth,
  parseMonthKey,
  type SpreadMonth,
} from './spread.utils';
import type { AddBudgetLineDialogResult } from './dialog-result';

export interface BudgetLineDialogData {
  budgetId: string;
  budgetMonth: number;
  budgetYear: number;
}

type EntryMode = 'single' | 'spread';
type AmountMode = 'total' | 'perMonth';

/**
 * PUL-329 v2 — d'où vient un revenu, en un seul contrôle exclusif. Les deux
 * bascules qui coexistaient (PUL-292 « je rembourse le mois prochain » et le
 * retrait d'objectif) pouvaient être armées ensemble alors qu'elles décrivent
 * deux provenances incompatibles. `asset` est « Tiré de mon patrimoine » :
 * derrière le flag, et seulement s'il existe un élément à débiter.
 */
type IncomeOrigin = 'regular' | 'savingsGoal' | 'repayNextMonth' | 'asset';

interface AddBudgetLineModel {
  name: string;
  kind: TransactionKind;
  recurrence: TransactionRecurrence;
  isChecked: boolean;
  tagIds: string[];
  savingsGoalId: string | null;
  sourceSavingsGoalId: string | null;
  assetId: string | null;
  accountId: string | null;
  money: AmountFormSlice;
}

@Component({
  selector: 'pulpe-budget-line-dialog',
  imports: [
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatSlideToggleModule,
    TranslocoPipe,
    AppCurrencyPipe,
    TransactionIconPipe,
    TransactionLabelPipe,
    FormField,
    AmountInput,
    TagPicker,
    SavingsGoalPickerField,
    ExpenseSuggestion,
    AccountPickerField,
    MovementEffectBlock,
  ],
  host: { 'data-testid': 'add-budget-line-dialog' },
  template: `
    <h2 mat-dialog-title class="text-headline-small">
      {{
        'budget.newForecast'
          | transloco
            : {
                nature: 'transactionKindIndefinite.' + model().kind | transloco,
              }
      }}
    </h2>

    <mat-dialog-content>
      <div class="pt-4">
        <div class="flex flex-col gap-4">
          <mat-form-field
            appearance="outline"
            subscriptSizing="dynamic"
            class="w-full"
          >
            <mat-label>{{ 'budget.forecastNameLabel' | transloco }}</mat-label>
            <input
              matInput
              [formField]="addForm.name"
              [placeholder]="'budget.forecastNamePlaceholder' | transloco"
              data-testid="new-line-name"
            />
            @if (nameErrors().required) {
              <mat-error>{{
                'budget.forecastNameRequired' | transloco
              }}</mat-error>
            } @else if (nameErrors().minLength) {
              <mat-error>{{
                'budget.forecastNameMinLength' | transloco
              }}</mat-error>
            }
          </mat-form-field>

          <mat-form-field
            appearance="outline"
            subscriptSizing="dynamic"
            class="w-full"
          >
            <mat-label>{{ 'budget.forecastTypeLabel' | transloco }}</mat-label>
            <mat-select
              [formField]="addForm.kind"
              (selectionChange)="onKindChange($event.value)"
              data-testid="new-line-kind"
            >
              <mat-option value="income">
                <mat-icon class="text-financial-income">{{
                  'income' | transactionIcon
                }}</mat-icon>
                <span>{{ 'income' | transactionLabel }}</span>
              </mat-option>
              <mat-option value="expense">
                <mat-icon class="text-financial-negative">{{
                  'expense' | transactionIcon
                }}</mat-icon>
                <span>{{ 'expense' | transactionLabel }}</span>
              </mat-option>
              <mat-option value="saving">
                <mat-icon class="text-primary">{{
                  'saving' | transactionIcon
                }}</mat-icon>
                <span>{{ 'saving' | transactionLabel }}</span>
              </mat-option>
            </mat-select>
            @if (kindErrors().required) {
              <mat-error>{{
                'budget.forecastTypeRequired' | transloco
              }}</mat-error>
            }
          </mat-form-field>

          @if (isSpreadAvailable()) {
            <mat-button-toggle-group
              [value]="mode()"
              (change)="setMode($event.value)"
              hideSingleSelectionIndicator
              [attr.aria-label]="'budget.spreadModeLabel' | transloco"
              class="w-full"
              data-testid="spread-mode-toggle"
            >
              <mat-button-toggle
                value="single"
                class="flex-1"
                data-testid="spread-mode-single"
              >
                {{ 'budget.spreadModeOnce' | transloco }}
              </mat-button-toggle>
              <mat-button-toggle
                value="spread"
                class="flex-1"
                data-testid="spread-mode-spread"
              >
                <mat-icon class="mr-1 align-middle">calendar_month</mat-icon>
                {{ 'budget.spreadModeSpread' | transloco }}
              </mat-button-toggle>
            </mat-button-toggle-group>
          }

          @if (mode() === 'spread') {
            <mat-button-toggle-group
              [value]="amountMode()"
              (change)="setAmountMode($event.value)"
              hideSingleSelectionIndicator
              [attr.aria-label]="'budget.spreadAmountModeLabel' | transloco"
              class="w-full"
              data-testid="spread-amount-mode-toggle"
            >
              <mat-button-toggle
                value="total"
                class="flex-1"
                data-testid="spread-amount-total"
              >
                {{ 'budget.spreadAmountModeTotal' | transloco }}
              </mat-button-toggle>
              <mat-button-toggle
                value="perMonth"
                class="flex-1"
                data-testid="spread-amount-permonth"
              >
                {{ 'budget.spreadAmountModePerMonth' | transloco }}
              </mat-button-toggle>
            </mat-button-toggle-group>
          }

          <pulpe-amount-input
            [control]="addForm.money"
            [label]="amountLabel()"
          />

          @if (model().kind === 'saving') {
            <pulpe-savings-goal-picker-field
              [value]="model().savingsGoalId"
              [budgetPeriod]="budgetPeriod()"
              (valueChanged)="
                model.update((m) => ({ ...m, savingsGoalId: $event }))
              "
            />
          }

          @if (model().kind !== 'income') {
            <pulpe-account-picker-field
              list="counterpart"
              [kind]="model().kind"
              [accountId]="model().accountId"
              [value]="model().assetId"
              testId="counterpart-picker"
              (valueChanged)="setAssetLink($event)"
            />
            <pulpe-expense-suggestion
              [kind]="model().kind"
              [savingsGoalId]="model().savingsGoalId"
              [amount]="plannedWithdrawalAmount()"
              [counterpartId]="model().assetId"
              (convert)="setKind('expense')"
            />
          }

          @if (model().kind === 'income') {
            <mat-form-field
              appearance="outline"
              subscriptSizing="dynamic"
              class="w-full"
            >
              <mat-label>{{
                'budget.incomeOrigin.label' | transloco
              }}</mat-label>
              <mat-select
                [value]="incomeOrigin()"
                (selectionChange)="setIncomeOrigin($event.value)"
                data-testid="new-line-income-origin"
              >
                <mat-option value="regular">{{
                  'budget.incomeOrigin.regular' | transloco
                }}</mat-option>
                <mat-option value="savingsGoal">{{
                  'budget.incomeOrigin.savingsGoal' | transloco
                }}</mat-option>
                <mat-option value="repayNextMonth">{{
                  'budget.incomeOrigin.repayNextMonth' | transloco
                }}</mat-option>
                @if (isAssetOriginOffered()) {
                  <mat-option value="asset">{{
                    'budget.incomeOrigin.asset' | transloco
                  }}</mat-option>
                }
              </mat-select>
            </mat-form-field>

            @if (incomeOrigin() === 'savingsGoal') {
              <pulpe-savings-goal-picker-field
                mode="plannedWithdrawal"
                [value]="model().sourceSavingsGoalId"
                [budgetPeriod]="budgetPeriod()"
                [withdrawalAmount]="plannedWithdrawalAmount()"
                (valueChanged)="
                  model.update((m) => ({ ...m, sourceSavingsGoalId: $event }))
                "
              />
            }

            @if (incomeOrigin() === 'asset') {
              <pulpe-account-picker-field
                list="counterpart"
                kind="income"
                [accountId]="model().accountId"
                [value]="model().assetId"
                testId="counterpart-picker"
                (valueChanged)="setAssetLink($event)"
              />
            }
          }

          <!-- « Remettre le mois prochain » writes the withdrawal pair, which
               carries no account: iOS hides the field there too. -->
          @if (
            !(model().kind === 'income' && incomeOrigin() === 'repayNextMonth')
          ) {
            <pulpe-account-picker-field
              [value]="model().accountId"
              [errorKey]="accountErrorKey()"
              (valueChanged)="setAccount($event)"
            />
            <pulpe-movement-effect-block
              [effect]="effect()"
              [isIncome]="model().kind === 'income'"
            />
          }

          @if (mode() === 'spread') {
            <div class="flex flex-col gap-4" data-testid="spread-section">
              <div class="flex gap-3">
                <mat-form-field
                  appearance="outline"
                  subscriptSizing="dynamic"
                  class="flex-1"
                >
                  <mat-label>{{
                    'budget.spreadFromLabel' | transloco
                  }}</mat-label>
                  <mat-select
                    [value]="startKey()"
                    (selectionChange)="setStart($event.value)"
                    data-testid="spread-from"
                  >
                    @for (m of monthOptions(); track m.key) {
                      <mat-option [value]="m.key">{{ m.label }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>

                <mat-form-field
                  appearance="outline"
                  subscriptSizing="dynamic"
                  class="flex-1"
                >
                  <mat-label>{{
                    'budget.spreadToLabel' | transloco
                  }}</mat-label>
                  <mat-select
                    [value]="endKey()"
                    (selectionChange)="setEnd($event.value)"
                    data-testid="spread-to"
                  >
                    @for (m of monthOptions(); track m.key) {
                      <mat-option [value]="m.key">{{ m.label }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>
              </div>

              <p class="text-body-small text-on-surface-variant">
                {{ 'budget.spreadHelp' | transloco }}
              </p>

              @if (rangeMonths().length > 0) {
                <div
                  role="group"
                  [attr.aria-label]="'budget.spreadMonthsLabel' | transloco"
                  class="flex flex-wrap gap-2"
                  data-testid="spread-months-grid"
                >
                  @for (m of rangeMonths(); track m.key) {
                    <button
                      type="button"
                      class="spread-month-chip"
                      [class.is-selected]="isSelected(m.key)"
                      [attr.aria-pressed]="isSelected(m.key)"
                      (click)="toggleMonth(m.key)"
                      [attr.data-testid]="'spread-month-' + m.key"
                    >
                      {{ m.shortLabel }}
                    </button>
                  }
                </div>
              }

              @if (spreadError(); as errorKey) {
                <p
                  role="alert"
                  class="text-error text-body-small"
                  data-testid="spread-error"
                >
                  {{ errorKey | transloco }}
                </p>
              } @else if (selectedCount() > 0) {
                @if (amountMode() === 'total') {
                  <div
                    class="flex flex-col gap-2"
                    data-testid="spread-breakdown"
                  >
                    @for (row of breakdownRows(); track row.key) {
                      <div
                        class="flex items-center justify-between rounded-corner-small bg-surface-container-low px-3 py-2"
                        [attr.data-testid]="'spread-breakdown-' + row.key"
                      >
                        <span class="text-body-medium text-on-surface-variant">
                          {{ row.label }}
                        </span>
                        <span
                          class="text-body-medium font-medium ph-no-capture"
                        >
                          {{ row.amount | appCurrency: currency() : '1.2-2' }}
                        </span>
                      </div>
                    }
                  </div>
                }
                <div
                  class="flex items-center justify-between rounded-corner-medium bg-surface-container px-4 py-3"
                  data-testid="spread-total-echo"
                >
                  <span class="text-body-medium text-on-surface-variant">
                    {{
                      'budget.spreadTotalLabel'
                        | transloco: { count: selectedCount() }
                    }}
                  </span>
                  <span class="text-title-medium font-medium ph-no-capture">
                    {{ spreadTotal() | appCurrency: currency() : '1.0-0' }}
                  </span>
                </div>
              }
            </div>
          } @else {
            <pulpe-tag-picker [control]="addForm.tagIds" />
            @if (model().kind === 'saving') {
              <button
                matButton="tonal"
                type="button"
                (click)="requestSavingsWithdrawal()"
                data-testid="open-savings-withdrawal"
              >
                <mat-icon>savings</mat-icon>
                {{ 'budget.savingsWithdrawal.cta' | transloco }}
              </button>
            }
            <!--
              Un retrait planifié naît non pointé : il se réalise en créant le
              revenu réel, pas en cochant une case. Offrir la bascule ferait
              croire l'inverse.
            -->
            @if (incomeOrigin() !== 'savingsGoal') {
              <div class="flex items-center justify-between py-2 px-1">
                <span class="text-body-medium text-on-surface">{{
                  'budget.forecastCheckedToggle' | transloco
                }}</span>
                <mat-slide-toggle
                  [formField]="addForm.isChecked"
                  [aria-label]="'budget.forecastCheckedToggle' | transloco"
                />
              </div>
            }
          }
        </div>
      </div>
    </mat-dialog-content>

    @if (conversionError()) {
      <p role="alert" class="text-error text-body-small px-6 pb-2">
        {{ 'common.conversionError' | transloco }}
      </p>
    }
    <mat-dialog-actions align="end">
      <button matButton (click)="cancel()" data-testid="cancel-new-line">
        {{ 'common.cancel' | transloco }}
      </button>
      <button
        matButton="filled"
        color="primary"
        (click)="handleSubmit()"
        [disabled]="!canSubmit()"
        [attr.aria-describedby]="effectBlockId"
        data-testid="add-new-line"
      >
        <mat-icon>add</mat-icon>
        {{ 'common.add' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .spread-month-chip {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 4.5rem;
      min-height: 2.75rem;
      padding: 0.375rem 0.75rem;
      border-radius: var(--mat-sys-corner-full);
      border: 1px solid var(--mat-sys-outline);
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-label-large);
      cursor: pointer;
      transition:
        background-color 150ms var(--pulpe-ease-standard),
        color 150ms var(--pulpe-ease-standard),
        border-color 150ms var(--pulpe-ease-standard);

      &.is-selected {
        background-color: var(--mat-sys-primary);
        border-color: var(--mat-sys-primary);
        color: var(--mat-sys-on-primary);
        text-decoration: none;
      }

      &:not(.is-selected) {
        text-decoration: line-through;
      }

      &:focus-visible {
        outline: 2px solid var(--mat-sys-primary);
        outline-offset: 2px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddBudgetLineDialog {
  readonly #dialogRef =
    inject<MatDialogRef<AddBudgetLineDialog, AddBudgetLineDialogResult>>(
      MatDialogRef,
    );
  readonly #data = inject<BudgetLineDialogData>(MAT_DIALOG_DATA);
  readonly #settings = inject(UserSettingsStore);
  readonly #converter = inject(CurrencyConverterService);
  readonly #logger = inject(Logger);
  readonly #staleRateNotifier = inject(StaleRateNotifier);
  readonly #initialAccountId = injectInitialAccountId();
  readonly #isAssetLinkEnabled = inject(PostHogService).isFeatureEnabled(
    FEATURE_FLAGS.NET_WORTH,
  );

  protected readonly currency = this.#settings.currency;

  #previousKind: TransactionKind = 'expense';

  protected readonly model = signal<AddBudgetLineModel>({
    name: '',
    kind: 'expense',
    recurrence: 'one_off',
    isChecked: false,
    tagIds: [],
    savingsGoalId: null,
    sourceSavingsGoalId: null,
    assetId: null,
    accountId: this.#initialAccountId(),
    money: createAmountSlice({ initialCurrency: this.#settings.currency() }),
  });

  protected readonly addForm = form(this.model, (path) => {
    required(path.name, { message: 'budget.forecastNameRequired' });
    minLength(path.name, 2, { message: 'budget.forecastNameMinLength' });
    applyAmountValidators(path.money);
    required(path.kind, { message: 'budget.forecastTypeRequired' });
  });

  protected readonly effectBlockId = MOVEMENT_EFFECT_BLOCK_ID;
  readonly #month = inject(BudgetDetailsStore, { optional: true });
  // A spread fans out over several months: no single effect to announce.
  protected readonly effect = injectMovementEffect(() => {
    const month = this.#month?.movementEffectMonth();
    const amount = this.plannedWithdrawalAmount();
    if (!month || amount === null || this.mode() === 'spread') return null;
    const { kind, assetId, accountId, isChecked } = this.model();
    return {
      ...month,
      before: null,
      after: {
        type: 'budgetLine',
        kind,
        amount,
        accountId,
        assetId,
        checkedAt: isChecked ? new Date().toISOString() : null,
      },
    };
  });

  // Same cached read as the picker: nothing to fetch with the flag off.
  readonly #netWorth = this.#isAssetLinkEnabled
    ? injectNetWorthResource()
    : null;
  readonly #keptCounterpart = injectKeptCounterpart();

  #isIncomeOriginOffered(accountId: string | null): boolean {
    const { own, owe, separated } = accountChoices(
      this.#netWorth?.value()?.assets ?? [],
      { list: 'counterpart', kind: 'income', accountId },
    );
    return own.length + owe.length + separated.length > 0;
  }

  protected readonly isAssetOriginOffered = computed(() =>
    this.#isIncomeOriginOffered(this.model().accountId),
  );

  // « Compte » and the link cannot name the same element.
  protected readonly accountErrorKey = computed(() => {
    const { accountId, assetId } = this.model();
    return accountId !== null && accountId === assetId
      ? 'netWorth.account.sameAsLink'
      : null;
  });

  // Picking the link on the account the form started on frees the account
  // rather than blocking a form the user did not get wrong (CA45). An account
  // picked by hand stays, and the CA25 message asks for another one.
  protected setAssetLink(assetId: string | null): void {
    this.model.update((m) => ({
      ...m,
      assetId,
      accountId:
        m.accountId === assetId && m.accountId === this.#initialAccountId()
          ? null
          : m.accountId,
    }));
  }

  protected readonly nameErrors = touchedFieldErrors(
    () => this.addForm.name,
    'required',
    'minLength',
  );
  protected readonly kindErrors = touchedFieldErrors(
    () => this.addForm.kind,
    'required',
  );

  // ── Spread (PUL-17) state ──
  readonly #mode = linkedSignal<TransactionKind, EntryMode>({
    source: () => this.model().kind,
    // Income can't be spread (V1): force single on income, preserve the user's
    // choice otherwise. Declarative replacement for the old constructor effect.
    computation: (kind, prev) =>
      kind === 'income' ? 'single' : (prev?.value ?? 'single'),
  });
  protected readonly mode = this.#mode.asReadonly();

  // Total↔Par-mois amount interpretation in spread mode. Total is the default:
  // the user types a TOTAL and the server divides it across the selected months
  // (the client divides only for the live breakdown preview). Distinct from the
  // single/spread EntryMode above.
  readonly #amountMode = signal<AmountMode>('total');
  protected readonly amountMode = this.#amountMode.asReadonly();

  // Idempotency key for THIS create intent (PUL-17). Minted ONCE per dialog
  // instance and reused across submit retries, so a double-tap or a retry after a
  // post-commit failure replays the same spread group server-side instead of
  // creating a duplicate. A new dialog = a new intent = a new key.
  readonly #spreadGroupId = crypto.randomUUID();

  // Income-only, exclusive. `repayNextMonth` (PUL-292) hands a
  // `savingsWithdrawal` prefill back so the caller opens the two-month flow;
  // `savingsGoal` (PUL-329 v2) creates a plain forecast carrying its source.
  // Ignored for non-income kinds.
  readonly #incomeOrigin = signal<IncomeOrigin>('regular');
  protected readonly incomeOrigin = this.#incomeOrigin.asReadonly();

  // Le contrôle porte sur le montant converti dans la devise du compte
  // (RG-009), jamais sur la saisie étrangère — même règle que le retrait réel.
  readonly #conversionPreview = injectLiveConversionPreview(
    computed(() => this.model().money.amount),
    computed(() => this.model().money.inputCurrency),
    this.#settings.currency,
  );

  protected readonly plannedWithdrawalAmount = computed<number | null>(() => {
    const { amount, inputCurrency } = this.model().money;
    if (amount === null || amount <= 0) return null;
    if (inputCurrency === this.#settings.currency()) return amount;
    const preview = this.#conversionPreview();
    if (preview.status !== 'ready' && preview.status !== 'fallback')
      return null;
    return preview.convertedAmount ?? null;
  });

  readonly #start = signal<SpreadMonth>({
    year: this.#data.budgetYear,
    month: this.#data.budgetMonth,
  });
  readonly #end = signal<SpreadMonth>(
    defaultSpreadEnd({
      year: this.#data.budgetYear,
      month: this.#data.budgetMonth,
    }),
  );
  // Months explicitly deselected by the user (a month not in this set is selected).
  readonly #deselected = signal<ReadonlySet<string>>(new Set());

  protected readonly startKey = computed(() => monthKey(this.#start()));
  protected readonly endKey = computed(() => monthKey(this.#end()));

  // Spread is offered for expense/saving only — revenu lissé is out of scope (V1).
  protected readonly isSpreadAvailable = computed(
    () => this.model().kind !== 'income',
  );

  protected readonly amountLabel = computed(() => {
    if (this.#mode() !== 'spread') return 'transactionForm.amountLabel';
    return this.#amountMode() === 'total'
      ? 'budget.spreadAmountTotalLabel'
      : 'budget.spreadAmountPerMonthLabel';
  });

  readonly #dateFnsLocale = computed(() =>
    dateFnsLocaleFor(this.#settings.locale(), this.#settings.currency()),
  );

  // 36-month horizon from the start budget month for the De/À pickers.
  protected readonly monthOptions = computed(() => {
    const base = { year: this.#data.budgetYear, month: this.#data.budgetMonth };
    const last = offsetMonth(base, MAX_SPREAD_MONTHS - 1);
    return enumerateMonths(base, last).map((m) => ({
      key: monthKey(m),
      label: this.#formatMonth(m, 'MMMM yyyy'),
      shortLabel: this.#formatMonth(m, 'MMM yy'),
    }));
  });

  protected readonly rangeMonths = computed(() =>
    enumerateMonths(this.#start(), this.#end()).map((m) => ({
      key: monthKey(m),
      shortLabel: this.#formatMonth(m, 'MMM yy'),
    })),
  );

  protected readonly selectedMonths = computed<SpreadMonth[]>(() => {
    const deselected = this.#deselected();
    return enumerateMonths(this.#start(), this.#end()).filter(
      (m) => !deselected.has(monthKey(m)),
    );
  });

  protected readonly selectedCount = computed(
    () => this.selectedMonths().length,
  );

  // The period a created line lands in — bounds which savings goals it can link.
  // A spread fans the line out over `selectedMonths()`, and the server refuses
  // the WHOLE batch as soon as one month falls past a goal's deadline. The last
  // selected month is the one that decides, so it is the period the picker must
  // validate against — the anchor alone would green-light a goal that expires
  // mid-range. Falls back to the anchor when there is nothing to spread over.
  protected readonly budgetPeriod = computed<BudgetPeriod>(() => {
    const months = this.selectedMonths();
    if (this.#mode() !== 'spread' || months.length === 0) {
      return { month: this.#data.budgetMonth, year: this.#data.budgetYear };
    }
    return months[months.length - 1];
  });

  // The aggregated total of the plan. In `total` mode the entered amount IS the
  // total; in `perMonth` mode it is the per-month amount × the selected count.
  protected readonly spreadTotal = computed(() => {
    const amount = this.model().money.amount ?? 0;
    return this.#amountMode() === 'total'
      ? amount
      : amount * this.selectedCount();
  });

  // Live per-month breakdown for `total` mode — uses the SAME cents-preserving
  // division as the server (`splitTotalPreserving`), so the preview equals what
  // is persisted. Each tranche is paired with its selected month's label.
  protected readonly breakdownRows = computed(() => {
    const months = this.selectedMonths();
    const total = this.model().money.amount ?? 0;
    if (this.#amountMode() !== 'total' || months.length === 0 || total <= 0) {
      return [];
    }
    const tranches = splitTotalPreserving(total, months.length);
    return months.map((m, index) => ({
      key: monthKey(m),
      label: this.#formatMonth(m, 'MMMM yyyy'),
      amount: tranches[index],
    }));
  });

  protected readonly spreadError = computed<string | null>(() => {
    const span = monthSpan(this.#start(), this.#end());
    if (span < 1) return 'budget.spreadErrorEndBeforeStart';
    if (span > MAX_SPREAD_MONTHS) return 'budget.spreadErrorTooManyMonths';
    if (this.selectedCount() === 0) return 'budget.spreadErrorNoMonths';
    return null;
  });

  protected isSelected(key: string): boolean {
    return !this.#deselected().has(key);
  }

  protected setMode(mode: EntryMode): void {
    this.#mode.set(mode);
  }

  protected onKindChange(kind: TransactionKind): void {
    const from = this.#previousKind;
    this.#previousKind = kind;
    if (kind !== 'saving') {
      this.model.update((model) => ({ ...model, savingsGoalId: null }));
    }
    const counterpartId = this.#keptCounterpart({
      from: { kind: from, counterpartId: this.model().assetId },
      to: { kind, accountId: this.model().accountId },
      stored: null,
    });
    if (kind !== 'income') this.setIncomeOrigin('regular');
    this.model.update((model) => ({ ...model, assetId: counterpartId }));
  }

  protected setKind(kind: TransactionKind): void {
    this.model.update((model) => ({ ...model, kind }));
    this.onKindChange(kind);
  }

  protected setAccount(accountId: string | null): void {
    this.model.update((model) => ({
      ...model,
      accountId,
      assetId: this.#keptCounterpart({
        from: { kind: model.kind, counterpartId: model.assetId },
        to: { kind: model.kind, accountId },
        stored: null,
      }),
    }));
    if (
      this.#incomeOrigin() === 'asset' &&
      !this.#isIncomeOriginOffered(accountId)
    ) {
      this.setIncomeOrigin('regular');
    }
  }

  /** Une origine efface l'état des autres : elles s'excluent. */
  protected setIncomeOrigin(origin: IncomeOrigin): void {
    this.#incomeOrigin.set(origin);
    this.model.update((model) => ({
      ...model,
      sourceSavingsGoalId: null,
      assetId: null,
      isChecked: origin === 'savingsGoal' ? false : model.isChecked,
    }));
  }

  protected setAmountMode(mode: AmountMode): void {
    this.#amountMode.set(mode);
  }

  protected setStart(key: string): void {
    this.#start.set(parseMonthKey(key));
  }

  protected setEnd(key: string): void {
    this.#end.set(parseMonthKey(key));
  }

  protected toggleMonth(key: string): void {
    this.#deselected.update((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  protected readonly conversionError = signal(false);
  protected readonly isSubmitting = signal(false);
  protected readonly canSubmit = computed(() => {
    if (this.isSubmitting() || this.accountErrorKey() !== null) return false;
    if (this.#mode() === 'spread') {
      return this.addForm().valid() && this.spreadError() === null;
    }
    if (this.#isPlannedWithdrawal() && !this.model().sourceSavingsGoalId) {
      return false;
    }
    return this.addForm().valid();
  });

  readonly #isPlannedWithdrawal = computed(
    () =>
      this.model().kind === 'income' && this.#incomeOrigin() === 'savingsGoal',
  );

  protected async handleSubmit(): Promise<void> {
    if (this.#mode() === 'spread') {
      await this.#submitSpread();
      return;
    }
    const lineDraft = this.model();
    if (
      lineDraft.kind === 'income' &&
      this.#incomeOrigin() === 'repayNextMonth'
    ) {
      this.#dialogRef.close({
        mode: 'savingsWithdrawal',
        prefill: {
          amount: lineDraft.money.amount ?? 0,
          source: lineDraft.name.trim(),
          inputCurrency: lineDraft.money.inputCurrency,
        },
      });
      return;
    }
    await this.#submitSingle();
  }

  // PUL-292 — saving-kind shortcut into the two-month withdrawal flow. Bypasses
  // form validation on purpose: it redirects instead of submitting, and only
  // hands over a prefill when an amount was actually typed (the withdrawal
  // dialog otherwise starts at its amount step with the deficit chip).
  protected requestSavingsWithdrawal(): void {
    const lineDraft = this.model();
    const typedAmount = lineDraft.money.amount ?? 0;
    this.#dialogRef.close({
      mode: 'savingsWithdrawal',
      ...(typedAmount > 0
        ? {
            prefill: {
              amount: typedAmount,
              source: lineDraft.name.trim(),
              inputCurrency: lineDraft.money.inputCurrency,
            },
          }
        : {}),
    });
  }

  async #submitSingle(): Promise<void> {
    await runFormSubmit({
      form: this.addForm,
      isSubmitting: this.isSubmitting,
      conversionError: this.conversionError,
      prepare: () => {
        const lineDraft = this.model();
        return {
          amountSlice: lineDraft.money,
          targetCurrency: this.#settings.currency(),
          converter: this.#converter,
          logger: this.#logger,
          build: (amount, metadata) =>
            budgetLineCreateFromFormSchema.parse({
              budgetId: this.#data.budgetId,
              name: lineDraft.name.trim(),
              amount,
              kind: lineDraft.kind,
              recurrence: lineDraft.recurrence,
              isChecked: this.#isPlannedWithdrawal()
                ? false
                : lineDraft.isChecked,
              tagIds: lineDraft.tagIds,
              savingsGoalId:
                lineDraft.kind === 'saving' ? lineDraft.savingsGoalId : null,
              sourceSavingsGoalId: this.#isPlannedWithdrawal()
                ? lineDraft.sourceSavingsGoalId
                : null,
              assetId: this.#isAssetLinkEnabled ? lineDraft.assetId : undefined,
              accountId: this.#isAssetLinkEnabled
                ? lineDraft.accountId
                : undefined,
              conversion: metadata,
            }),
        };
      },
      onSuccess: (value, outcome) => {
        this.#staleRateNotifier.notify(outcome);
        this.#dialogRef.close({ mode: 'single', value });
      },
    });
  }

  async #submitSpread(): Promise<void> {
    await runFormSubmit({
      form: this.addForm,
      isSubmitting: this.isSubmitting,
      conversionError: this.conversionError,
      prepare: () => {
        const lineDraft = this.model();
        return {
          amountSlice: lineDraft.money,
          targetCurrency: this.#settings.currency(),
          converter: this.#converter,
          logger: this.#logger,
          build: (amount, metadata) =>
            budgetLineSpreadCreateFromFormSchema.parse({
              name: lineDraft.name.trim(),
              kind: lineDraft.kind,
              mode: this.#amountMode(),
              amount,
              months: this.selectedMonths(),
              conversion: metadata,
              savingsGoalId:
                lineDraft.kind === 'saving' ? lineDraft.savingsGoalId : null,
              assetId: this.#isAssetLinkEnabled ? lineDraft.assetId : undefined,
              accountId: this.#isAssetLinkEnabled
                ? lineDraft.accountId
                : undefined,
              spreadGroupId: this.#spreadGroupId,
            }),
        };
      },
      onSuccess: (value, outcome) => {
        this.#staleRateNotifier.notify(outcome);
        this.#dialogRef.close({ mode: 'spread', value });
      },
    });
  }

  protected cancel(): void {
    this.#dialogRef.close();
  }

  #formatMonth(period: SpreadMonth, pattern: string): string {
    return formatDate(new Date(period.year, period.month - 1, 1), pattern, {
      locale: this.#dateFnsLocale(),
    });
  }
}
