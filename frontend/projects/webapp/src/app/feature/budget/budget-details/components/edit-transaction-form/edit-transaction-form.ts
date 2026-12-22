import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  linkedSignal,
  untracked,
} from '@angular/core';
import {
  FormField,
  form,
  required,
  minLength,
  maxLength,
  validate,
} from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  type Transaction,
  type TransactionKind,
  type TransactionUpdate,
  FEATURE_FLAGS,
} from 'pulpe-shared';
import { transactionUpdateFromFormSchema } from './edit-transaction-form.schema';
import { startOfMonth, endOfMonth } from 'date-fns';
import {
  applyAmountValidators,
  type AmountFormSlice,
  createInitialAmountSlice,
  CURRENCY_CONFIG,
  CurrencyConverterService,
  isCurrencyPickerVisible,
  runFormSubmit,
  StaleRateNotifier,
} from '@core/currency';
import { PostHogService } from '@core/analytics/posthog';
import { UserSettingsStore } from '@core/user-settings';
import { touchedFieldErrors } from '@core/validators';
import { AmountInput } from '@app/pattern/amount-input/amount-input';
import {
  injectBaseAmount,
  injectMovementEffect,
  injectSeparatedAccountName,
  MovementEffectBlock,
} from '@app/pattern/movement-effect/movement-effect-block';
import { injectKeptCounterpart } from '@core/asset/net-worth';
import { BudgetDetailsStore } from '../../store/budget-details-store';
import { AccountPickerField } from '@app/pattern/account-picker/account-picker-field';
import { ExpenseSuggestion } from '@app/pattern/account-picker/expense-suggestion';
import { TagPicker } from '@app/pattern/tag-picker/tag-picker';
import { SavingsGoalSourceLine } from '@ui/savings-goal-source/savings-goal-source-line';
import { TransactionLabelPipe } from '@ui/transaction-display';
import { getDateDisplayFormats } from '@core/date/date-display-formats';
import { formatLocalDate } from '@core/date/format-local-date';
import { Logger } from '@core/logging/logger';

export type HideableField = 'kind' | 'tags';

interface EditTransactionModel {
  name: string;
  money: AmountFormSlice;
  kind: TransactionKind;
  transactionDate: Date;
  tagIds: string[];
  accountId: string | null;
  assetId: string | null;
}

interface DateOutOfRangeError {
  kind: 'dateOutOfRange';
  min: string;
  max: string;
}

@Component({
  selector: 'pulpe-edit-transaction-form',
  imports: [
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatDatepickerModule,
    TransactionLabelPipe,
    TranslocoPipe,
    FormField,
    RouterLink,
    AmountInput,
    SavingsGoalSourceLine,
    TagPicker,
    AccountPickerField,
    ExpenseSuggestion,
    MovementEffectBlock,
  ],

  template: `
    <form
      (ngSubmit)="onSubmit()"
      class="flex flex-col gap-6 min-w-0 px-1"
      novalidate
      [attr.aria-label]="'transactionForm.formAriaLabel' | transloco"
    >
      <!--
        PUL-329 — l'origine est un contexte, pas un champ : elle se lit, ne se
        modifie jamais. Le lien actif ouvre l'objectif (le dialog se ferme seul,
        MatDialog navigue avec closeOnNavigation) ; le lien cassé reste du texte.
      -->
      @if (sourceGoalName(); as goalName) {
        @if (transaction().sourceSavingsGoalId; as goalId) {
          <a
            [routerLink]="['/savings-goals', goalId]"
            class="text-label-large w-fit no-underline hover:underline"
            data-testid="edit-transaction-source-link"
          >
            <pulpe-savings-goal-source-line
              variant="detail"
              [goalId]="goalId"
              [goalName]="goalName"
            />
          </a>
        } @else {
          <pulpe-savings-goal-source-line
            class="text-label-large"
            variant="detail"
            [goalName]="goalName"
            data-testid="edit-transaction-source-broken"
          />
        }
      }

      <!-- Transaction Name Field -->
      <mat-form-field subscriptSizing="dynamic" class="w-full">
        <mat-label>{{ 'transactionForm.nameLabel' | transloco }}</mat-label>
        <input
          matInput
          [formField]="transactionForm.name"
          [placeholder]="'transactionForm.namePlaceholder' | transloco"
          aria-describedby="name-hint"
        />
        <mat-hint id="name-hint" align="end"
          >{{ model().name.length || 0 }}/100</mat-hint
        >
        @if (nameErrors().required) {
          <mat-error>
            {{ 'transactionForm.nameRequired' | transloco }}
          </mat-error>
        }
        @if (nameErrors().minLength) {
          <mat-error>
            {{ 'transactionForm.nameMinLength' | transloco }}
          </mat-error>
        }
        @if (nameErrors().maxLength) {
          <mat-error>
            {{ 'transactionForm.nameMaxLength' | transloco }}
          </mat-error>
        }
      </mat-form-field>

      <!-- Amount Field -->
      <pulpe-amount-input
        [control]="transactionForm.money"
        mode="edit"
        [originalCurrency]="originalCurrency()"
      />

      <!-- Type Field -->
      @if (!isFieldHidden('kind')) {
        <mat-form-field class="w-full" subscriptSizing="dynamic">
          <mat-label>{{ 'transactionForm.typeLabel' | transloco }}</mat-label>
          <mat-select
            [formField]="transactionForm.kind"
            (selectionChange)="onKindChange($event.value)"
            [attr.aria-label]="'transactionForm.typeLabel' | transloco"
          >
            <mat-option value="expense">
              <mat-icon class="mr-2 icon-filled">remove_circle</mat-icon>
              {{ 'expense' | transactionLabel }}
            </mat-option>
            <mat-option value="income">
              <mat-icon class="mr-2 icon-filled">add_circle</mat-icon>
              {{ 'income' | transactionLabel }}
            </mat-option>
            <mat-option value="saving">
              <mat-icon class="mr-2 icon-filled">savings</mat-icon>
              {{ 'saving' | transactionLabel }}
            </mat-option>
          </mat-select>
        </mat-form-field>
      }

      <!-- Date Field -->
      <mat-form-field class="w-full" subscriptSizing="dynamic">
        <mat-label>{{ 'transactionForm.dateLabel' | transloco }}</mat-label>
        <input
          matInput
          [matDatepicker]="picker"
          [min]="minDate()"
          [max]="maxDate()"
          [formField]="transactionForm.transactionDate"
          [placeholder]="
            'transactionForm.datePlaceholder'
              | transloco: { separator: dateSeparator() }
          "
          aria-describedby="date-hint"
          readonly
        />
        <mat-datepicker-toggle
          matIconSuffix
          [for]="picker"
          [attr.aria-label]="'transactionForm.openCalendar' | transloco"
        ></mat-datepicker-toggle>
        <mat-datepicker #picker></mat-datepicker>
        <mat-hint id="date-hint">{{
          minDateInput()
            ? ('transactionForm.dateHintBudget' | transloco)
            : ('transactionForm.dateHintMonth' | transloco)
        }}</mat-hint>
        @if (dateErrors().required) {
          <mat-error>
            {{ 'transactionForm.dateRequired' | transloco }}
          </mat-error>
        }
        @if (dateErrors().outOfRange; as range) {
          <mat-error>
            {{
              'transactionForm.dateOutOfRange'
                | transloco
                  : {
                      min: range.min,
                      max: range.max,
                    }
            }}
          </mat-error>
        }
      </mat-form-field>

      <!-- A movement under a prévision follows its account: no field. -->
      @if (hasAccountField()) {
        <pulpe-account-picker-field
          [kind]="model().kind"
          [value]="model().accountId"
          [linkedId]="hasCounterpartField() ? model().assetId : null"
          (valueChanged)="setAccount($event)"
        />
        @if (hasCounterpartField()) {
          @if (model().kind !== 'income') {
            <pulpe-account-picker-field
              list="counterpart"
              [kind]="model().kind"
              [accountId]="model().accountId"
              [value]="model().assetId"
              testId="counterpart-picker"
              (valueChanged)="model.update((m) => ({ ...m, assetId: $event }))"
            />
            <pulpe-expense-suggestion
              [kind]="model().kind"
              [savingsGoalId]="null"
              [amount]="baseAmount()"
              [counterpartId]="model().assetId"
              (convert)="setKind('expense')"
            />
          } @else if (
            transaction().assetId !== null &&
            transaction().assetId !== undefined
          ) {
            <pulpe-account-picker-field
              list="counterpart"
              kind="income"
              [accountId]="model().accountId"
              [value]="model().assetId"
              testId="counterpart-picker"
              (valueChanged)="model.update((m) => ({ ...m, assetId: $event }))"
            />
          }
        }
        <pulpe-movement-effect-block
          [effect]="effect()"
          [isIncome]="model().kind === 'income'"
          [separatedAccountName]="separatedAccountName()"
        />
      }
      <!-- Tags Field -->
      @if (!isFieldHidden('tags')) {
        <pulpe-tag-picker [control]="transactionForm.tagIds" />
      }
    </form>
    @if (conversionError()) {
      <p role="alert" class="text-error text-body-small px-1 pt-2">
        {{ 'common.conversionError' | transloco }}
      </p>
    }
  `,
  styles: `
    :host {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditTransactionForm {
  readonly #settings = inject(UserSettingsStore);
  readonly #converter = inject(CurrencyConverterService);
  readonly #logger = inject(Logger);
  readonly #staleRateNotifier = inject(StaleRateNotifier);
  readonly #isNetWorthEnabled = inject(PostHogService).isFeatureEnabled(
    FEATURE_FLAGS.NET_WORTH,
  );

  readonly transaction = input.required<Transaction>();

  readonly hiddenFields = input<HideableField[]>([]);
  readonly minDateInput = input<Date>();
  readonly maxDateInput = input<Date>();
  readonly updateTransaction = output<TransactionUpdate>();
  readonly cancelEdit = output<void>();

  readonly #isUpdating = signal(false);
  readonly isUpdating = this.#isUpdating.asReadonly();
  readonly canSubmit = computed(
    () => this.transactionForm().valid() && !this.#isUpdating(),
  );
  protected readonly conversionError = signal(false);

  readonly #dateLocale = computed(
    () => CURRENCY_CONFIG[this.#settings.currency()].locale,
  );

  protected readonly dateSeparator = computed(
    () => getDateDisplayFormats(this.#settings.currency()).separator,
  );

  protected readonly minDate = computed(
    () => this.minDateInput() ?? startOfMonth(new Date()),
  );
  protected readonly maxDate = computed(
    () => this.maxDateInput() ?? endOfMonth(new Date()),
  );

  protected readonly originalCurrency = computed(
    () => this.transaction().originalCurrency ?? null,
  );

  protected readonly sourceGoalName = computed(
    () => this.transaction().sourceSavingsGoalName ?? null,
  );

  protected readonly showCurrencySelector = computed(() =>
    isCurrencyPickerVisible({
      originalCurrency: this.originalCurrency(),
      userCurrency: this.#settings.currency(),
    }),
  );

  protected readonly model = linkedSignal({
    source: this.transaction,
    computation: (tx): EditTransactionModel =>
      untracked(() => ({
        name: tx.name,
        money: this.#initialMoneySlice(tx),
        kind: tx.kind,
        transactionDate: new Date(tx.transactionDate),
        tagIds: tx.tagIds ?? [],
        accountId: tx.accountId ?? null,
        assetId: tx.assetId ?? null,
      })),
  });

  readonly #previousKind = linkedSignal({
    source: this.transaction,
    computation: (tx) => tx.kind,
  });

  readonly #keptCounterpart = injectKeptCounterpart();
  readonly #month = inject(BudgetDetailsStore, { optional: true });
  protected readonly baseAmount = injectBaseAmount(() => this.model().money);
  protected readonly separatedAccountName = injectSeparatedAccountName(
    () => this.model().accountId,
  );
  protected readonly effect = injectMovementEffect(() => {
    const month = this.#month?.movementEffectMonth();
    const amount = this.baseAmount();
    if (!month || amount === null || !this.hasAccountField()) return null;
    const stored = this.transaction();
    const { kind, accountId, assetId } = this.model();
    return {
      ...month,
      before: {
        type: 'transaction',
        id: stored.id,
        kind: stored.kind,
        amount: stored.amount,
        accountId: stored.accountId ?? null,
        assetId: stored.assetId ?? null,
        budgetLineId: stored.budgetLineId,
        checkedAt: stored.checkedAt,
      },
      after: {
        type: 'transaction',
        id: stored.id,
        kind,
        amount,
        accountId,
        assetId: this.hasCounterpartField() ? assetId : null,
        budgetLineId: stored.budgetLineId,
        checkedAt: stored.checkedAt,
      },
    };
  });

  protected readonly hasAccountField = computed(
    () => this.#isNetWorthEnabled && this.transaction().budgetLineId === null,
  );

  protected readonly hasCounterpartField = computed(
    () =>
      this.hasAccountField() &&
      this.transaction().sourceSavingsGoalId == null &&
      this.transaction().sourceSavingsGoalName == null,
  );

  protected onKindChange(kind: TransactionKind): void {
    const from = this.#previousKind();
    this.#previousKind.set(kind);
    if (!this.hasCounterpartField()) return;
    this.model.update((m) => ({
      ...m,
      assetId: this.#keptCounterpart({
        from: { kind: from, counterpartId: m.assetId },
        to: { kind, accountId: m.accountId },
        stored: this.#storedCounterpart(),
      }),
    }));
  }

  protected setKind(kind: TransactionKind): void {
    this.model.update((m) => ({ ...m, kind }));
    this.onKindChange(kind);
  }

  protected setAccount(accountId: string | null): void {
    this.model.update((m) => ({
      ...m,
      accountId,
      ...(this.hasCounterpartField()
        ? {
            assetId: this.#keptCounterpart({
              from: { kind: m.kind, counterpartId: m.assetId },
              to: { kind: m.kind, accountId },
              stored: this.#storedCounterpart(),
            }),
          }
        : {}),
    }));
  }

  #storedCounterpart() {
    const tx = this.transaction();
    return {
      kind: tx.kind,
      accountId: tx.accountId ?? null,
      counterpartId: tx.assetId ?? null,
    };
  }

  #initialMoneySlice(tx: Transaction): AmountFormSlice {
    return createInitialAmountSlice({
      isPickerVisible: this.showCurrencySelector(),
      originalAmount: tx.originalAmount,
      originalCurrency: tx.originalCurrency,
      fallbackAmount: tx.amount,
      userCurrency: this.#settings.currency(),
    });
  }

  protected readonly transactionForm = form(this.model, (path) => {
    required(path.name);
    minLength(path.name, 2);
    maxLength(path.name, 100);
    applyAmountValidators(path.money);
    required(path.kind);
    required(path.transactionDate);
    validate(path.transactionDate, ({ value }) => {
      const date = value();
      if (!date || !(date instanceof Date) || isNaN(date.getTime()))
        return null;
      const min = this.minDate();
      const max = this.maxDate();
      if (date < min || date > max) {
        return {
          kind: 'dateOutOfRange',
          min: min.toLocaleDateString(this.#dateLocale()),
          max: max.toLocaleDateString(this.#dateLocale()),
        } satisfies DateOutOfRangeError;
      }
      return null;
    });
  });

  protected readonly nameErrors = touchedFieldErrors(
    () => this.transactionForm.name,
    'required',
    'minLength',
    'maxLength',
  );

  protected readonly dateErrors = computed(() => {
    const state = this.transactionForm.transactionDate();
    if (!state.touched())
      return {
        required: false,
        outOfRange: null as DateOutOfRangeError | null,
      };
    const errors = state.errors();
    const rangeErr = errors.find((e) => e.kind === 'dateOutOfRange') as
      | DateOutOfRangeError
      | undefined;
    return {
      required: errors.some((e) => e.kind === 'required'),
      outOfRange: rangeErr ?? null,
    };
  });

  protected isFieldHidden(field: HideableField): boolean {
    return this.hiddenFields().includes(field);
  }

  async onSubmit(): Promise<void> {
    await runFormSubmit({
      form: this.transactionForm,
      isSubmitting: this.#isUpdating,
      conversionError: this.conversionError,
      prepare: () => {
        const m = this.model();
        const { transactionDate, tagIds } = m;
        return {
          amountSlice: m.money,
          targetCurrency: this.#settings.currency(),
          converter: this.#converter,
          logger: this.#logger,
          build: (amount, metadata): TransactionUpdate =>
            transactionUpdateFromFormSchema.parse({
              name: m.name,
              amount,
              kind: m.kind,
              transactionDate: formatLocalDate(transactionDate),
              tagIds,
              accountId: this.hasAccountField() ? m.accountId : undefined,
              assetId: this.hasCounterpartField() ? m.assetId : undefined,
              conversion: metadata,
            }),
        };
      },
      onSuccess: (dto, outcome) => {
        this.#staleRateNotifier.notify(outcome);
        this.updateTransaction.emit(dto);
      },
    });
  }
}
