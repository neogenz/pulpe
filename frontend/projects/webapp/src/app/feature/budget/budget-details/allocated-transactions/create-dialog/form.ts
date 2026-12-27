import {
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  FormField,
  FormRoot,
  form,
  maxLength,
  required,
  validate,
} from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  type BudgetLine,
  NAME_MAX_LENGTH,
  type TransactionCreate,
} from 'pulpe-shared';

import { formatLocalDate } from '@core/date/format-local-date';
import {
  AmountFormSubmitter,
  applyAmountValidators,
  type AmountFormSlice,
  AppCurrencyPipe,
  createAmountSlice,
} from '@core/currency';
import { injectSavingsGoalProgressResource } from '@core/savings-goal/savings-goal-resources';
import { UserSettingsStore } from '@core/user-settings';
import { requiredText, touchedFieldErrors } from '@core/validators';
import { AmountInput } from '@app/pattern/amount-input/amount-input';
import { TagPicker } from '@app/pattern/tag-picker/tag-picker';
import { SavingsGoalSourceLine } from '@ui/savings-goal-source/savings-goal-source-line';
import { injectInPlaceSubmit } from '../../utils/in-place-submit';
import { computeBudgetPeriodDateConstraints } from './budget-period-date-constraints';

/**
 * PUL-329 v2 — contexte de réalisation d'un retrait annoncé. Présent seulement
 * quand la ligne porte une source encore rattachable : le formulaire préremplit
 * alors le reste à sortir et rappelle l'objectif débité, qu'on ne peut pas
 * changer ici.
 */
export interface WithdrawalRealizationContext {
  goalId: string;
  goalName: string;
  /** `max(0, prévu − réels alloués)` */
  remainingAmount: number;
}

export interface CreateAllocatedTransactionData {
  budgetLine: BudgetLine;
  budgetMonth: number;
  budgetYear: number;
  payDayOfMonth: number | null;
  withdrawalRealization?: WithdrawalRealizationContext | null;
  /** A refusal must throw: the box then shows why and keeps what was typed, otherwise it closes. */
  submit: (transaction: TransactionCreate) => Promise<void>;
}

interface CreateAllocatedTransactionModel {
  name: string;
  money: AmountFormSlice;
  transactionDate: Date;
  isChecked: boolean;
  tagIds: string[];
}

@Component({
  selector: 'pulpe-create-allocated-transaction-form',
  imports: [
    MatFormFieldModule,
    MatInputModule,
    MatDatepickerModule,
    MatSlideToggleModule,
    TranslocoPipe,
    FormField,
    FormRoot,
    AmountInput,
    AppCurrencyPipe,
    SavingsGoalSourceLine,
    TagPicker,
  ],
  template: `
    <form
      [formRoot]="transactionForm"
      class="flex flex-col gap-4"
      [attr.aria-label]="'transactionForm.formAriaLabel' | transloco"
    >
      @if (data().withdrawalRealization; as realization) {
        <div
          class="flex flex-col gap-1 rounded-corner-medium bg-surface-container p-3"
          data-testid="realize-withdrawal-context"
        >
          <pulpe-savings-goal-source-line
            class="text-label-small max-w-full"
            [goalId]="realization.goalId"
            [goalName]="realization.goalName"
          />
          @if (confirmedBalance() !== null) {
            <span class="text-label-small text-on-surface-variant">
              {{ 'savingsGoals.currentBalance' | transloco }}
              <span class="ph-no-capture">{{
                confirmedBalance()! | appCurrency: currency()
              }}</span>
            </span>
          }
          <span class="text-label-small text-on-surface-variant">
            {{ 'budgetLine.remainingPlannedWithdrawal' | transloco }}
            <span class="ph-no-capture">{{
              realization.remainingAmount | appCurrency: currency()
            }}</span>
          </span>
        </div>
      }

      <mat-form-field
        appearance="outline"
        subscriptSizing="dynamic"
        class="w-full"
      >
        <mat-label>{{ 'budget.tableDescription' | transloco }}</mat-label>
        <input
          matInput
          [formField]="transactionForm.name"
          [placeholder]="'transactionForm.namePlaceholder' | transloco"
          data-testid="transaction-name"
        />
        @if (nameErrors().required) {
          <mat-error>{{ 'budget.descriptionRequired' | transloco }}</mat-error>
        } @else if (nameErrors().maxLength) {
          <mat-error>{{ 'budget.descriptionMaxLength' | transloco }}</mat-error>
        }
      </mat-form-field>

      <pulpe-amount-input [control]="transactionForm.money" />

      <mat-form-field
        appearance="outline"
        subscriptSizing="dynamic"
        class="w-full"
      >
        <mat-label>{{ 'budget.dateLabel' | transloco }}</mat-label>
        <input
          matInput
          [matDatepicker]="picker"
          [min]="minDate()"
          [max]="maxDate()"
          [formField]="transactionForm.transactionDate"
          data-testid="transaction-date"
          readonly
        />
        <mat-datepicker-toggle matIconSuffix [for]="picker" />
        <mat-datepicker #picker />
        <mat-hint>{{ 'transactionForm.dateHintBudget' | transloco }}</mat-hint>
        @if (dateErrors().required) {
          <mat-error>{{
            'transactionForm.dateRequired' | transloco
          }}</mat-error>
        } @else if (dateErrors().dateOutOfRange) {
          <mat-error>{{
            'budget.dateOutOfBudgetPeriod' | transloco
          }}</mat-error>
        }
      </mat-form-field>

      <pulpe-tag-picker [control]="transactionForm.tagIds" />

      <div class="flex items-center justify-between py-2 px-1">
        @if (data().withdrawalRealization) {
          <span
            class="text-body-medium text-on-surface-variant"
            data-testid="realization-pointed"
          >
            {{ 'budgetLine.realizationPointed' | transloco }}
          </span>
        } @else {
          <span class="text-body-medium text-on-surface">{{
            'transactionForm.checkedToggle' | transloco
          }}</span>
          <mat-slide-toggle
            [formField]="transactionForm.isChecked"
            [aria-label]="'transactionForm.checkedToggle' | transloco"
          />
        }
      </div>
    </form>

    @if (conversionError()) {
      <p role="alert" class="text-error text-body-small pt-2">
        {{ 'common.conversionError' | transloco }}
      </p>
    }
  `,
  host: { class: 'block' },
})
export class CreateAllocatedTransactionForm {
  readonly #settings = inject(UserSettingsStore);
  readonly #submitter = inject(AmountFormSubmitter);

  readonly data = input.required<CreateAllocatedTransactionData>();
  /** The server accepted the movement. */
  readonly created = output<TransactionCreate>();
  readonly request = injectInPlaceSubmit<TransactionCreate>(
    (transaction) => this.data().submit(transaction),
    (transaction) => this.created.emit(transaction),
  );

  protected readonly currency = this.#settings.currency;

  // PUL-329 v2 — le solde confirmé plafonne ce qu'on peut sortir : il partage la
  // clé de cache du reste de l'app, que toute écriture budgétaire périme déjà.
  readonly #goalProgressResource = injectSavingsGoalProgressResource(
    () => this.data().withdrawalRealization?.goalId,
  );

  protected readonly confirmedBalance = computed(
    () => this.#goalProgressResource.value()?.confirmed ?? null,
  );

  readonly #dateConstraints = computed(() =>
    computeBudgetPeriodDateConstraints(
      this.data().budgetMonth,
      this.data().budgetYear,
      this.data().payDayOfMonth,
    ),
  );
  protected readonly minDate = computed(() => this.#dateConstraints().minDate);
  protected readonly maxDate = computed(() => this.#dateConstraints().maxDate);

  protected readonly conversionError = signal(false);

  // `data` is dialog/sheet-injected (MAT_DIALOG_DATA / MAT_BOTTOM_SHEET_DATA) and
  // immutable per instance, so `previous?.value` always wins after the first build —
  // user edits are preserved across any incidental re-runs.
  protected readonly model = linkedSignal<
    CreateAllocatedTransactionData,
    CreateAllocatedTransactionModel
  >({
    source: this.data,
    computation: (data, previous) =>
      untracked(
        () =>
          previous?.value ?? {
            // PUL-329 v2 — réaliser un retrait annoncé, c'est recopier la
            // prévision : le nom et ce qu'il en reste à sortir sont préremplis,
            // le montant réel restant libre de diverger.
            name: data.withdrawalRealization ? data.budgetLine.name : '',
            money: createAmountSlice({
              initialCurrency: this.#settings.currency(),
              initialAmount:
                data.withdrawalRealization?.remainingAmount || null,
            }),
            transactionDate: this.#dateConstraints().defaultDate,
            isChecked: !!data.withdrawalRealization,
            tagIds: [],
          },
      ),
  });

  protected readonly transactionForm = form(this.model, (path) => {
    requiredText(path.name);
    maxLength(path.name, NAME_MAX_LENGTH);
    applyAmountValidators(path.money);
    required(path.transactionDate);
    validate(path.transactionDate, ({ value }) => {
      const date = value();
      if (!date || !(date instanceof Date) || isNaN(date.getTime()))
        return null;
      const time = date.getTime();
      if (time < this.minDate().getTime() || time > this.maxDate().getTime())
        return { kind: 'dateOutOfRange' };
      return null;
    });
  });

  readonly canSubmit = computed(
    () =>
      this.transactionForm().valid() &&
      !this.transactionForm().submitting() &&
      !this.request.isSending(),
  );

  protected readonly nameErrors = touchedFieldErrors(
    () => this.transactionForm.name,
    'required',
    'maxLength',
  );
  protected readonly dateErrors = touchedFieldErrors(
    () => this.transactionForm.transactionDate,
    'required',
    'dateOutOfRange',
  );

  async submit(): Promise<void> {
    const m = this.model();
    const { budgetLine } = this.data();
    await this.#submitter.submit({
      form: this.transactionForm,
      money: m.money,
      conversionError: this.conversionError,
      build: (amount, fx): TransactionCreate => ({
        budgetId: budgetLine.budgetId,
        budgetLineId: budgetLine.id,
        name: m.name.trim(),
        amount,
        kind: budgetLine.kind,
        transactionDate: formatLocalDate(m.transactionDate),
        checkedAt: m.isChecked ? new Date().toISOString() : null,
        tagIds: m.tagIds,
        ...fx,
      }),
      onSuccess: (value) => void this.request.submit(value),
    });
  }
}
