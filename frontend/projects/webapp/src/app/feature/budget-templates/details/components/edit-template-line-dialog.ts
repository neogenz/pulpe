import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormField, form, minLength, required } from '@angular/forms/signals';
import {
  MatDialogRef,
  MAT_DIALOG_DATA,
  MatDialogModule,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import {
  FEATURE_FLAGS,
  type TemplateLine,
  type TransactionKind,
} from 'pulpe-shared';
import { editTemplateLineFromFormSchema } from './edit-template-line-dialog.schema';
import type { TemplateLineFormInput } from '../services/template-line-store';
import { TranslocoPipe } from '@jsverse/transloco';
import { FinancialKindDirective } from '@ui/financial-kind';
import {
  TransactionIconPipe,
  TransactionLabelPipe,
} from '@ui/transaction-display';
import {
  applyAmountValidators,
  createAmountSlice,
  createInitialAmountSlice,
  type AmountFormSlice,
  CurrencyConverterService,
  isCurrencyPickerVisible,
  runFormSubmit,
  StaleRateNotifier,
} from '@core/currency';
import { PostHogService } from '@core/analytics/posthog';
import { UserSettingsStore } from '@core/user-settings';
import { Logger } from '@core/logging/logger';
import { touchedFieldErrors } from '@core/validators';
import { AmountInput } from '@app/pattern/amount-input/amount-input';
import { TagPicker } from '@app/pattern/tag-picker/tag-picker';
import { injectKeptCounterpart } from '@core/asset/net-worth';
import {
  AccountPickerField,
  injectInitialAccountId,
} from '@pattern/account-picker/account-picker-field';
import {
  injectBaseAmount,
  injectTemplateLineEffect,
  MOVEMENT_EFFECT_BLOCK_ID,
  MovementEffectBlock,
} from '@pattern/movement-effect/movement-effect-block';
import { ExpenseSuggestion } from '@pattern/account-picker/expense-suggestion';
import { TemplateDetailsStore } from '../services/template-details-store';
import { SavingsGoalPickerField } from '@pattern/savings-goal-picker/savings-goal-picker-field';

const TRANSACTION_KINDS: readonly TransactionKind[] = [
  'income',
  'expense',
  'saving',
] as const;

export interface EditTemplateLineDialogData {
  line?: TemplateLine;
  templateName: string;
}

interface EditTemplateLineModel {
  name: string;
  money: AmountFormSlice;
  kind: TransactionKind;
  tagIds: string[];
  savingsGoalId: string | null;
  assetId: string | null;
  accountId: string | null;
}

@Component({
  selector: 'pulpe-edit-template-line-dialog',
  host: { 'data-testid': 'edit-template-line-dialog' },
  imports: [
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    TranslocoPipe,
    TransactionIconPipe,
    TransactionLabelPipe,
    FinancialKindDirective,
    FormField,
    AmountInput,
    TagPicker,
    SavingsGoalPickerField,
    ExpenseSuggestion,
    AccountPickerField,
    MovementEffectBlock,
  ],
  template: `
    <h2 mat-dialog-title class="text-headline-small">
      @if (isEditMode()) {
        {{ 'template.editLineTitle' | transloco }}
      } @else {
        {{ 'template.newLineTitle' | transloco }}
      }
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
              data-testid="edit-template-line-name"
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

          <pulpe-amount-input
            [control]="addForm.money"
            [mode]="mode()"
            [originalCurrency]="originalCurrency()"
          />

          <mat-form-field
            appearance="outline"
            subscriptSizing="dynamic"
            class="w-full"
          >
            <mat-label>{{ 'budget.forecastTypeLabel' | transloco }}</mat-label>
            <mat-select
              [formField]="addForm.kind"
              (selectionChange)="onKindChange($event.value)"
              data-testid="edit-template-line-kind"
            >
              @for (kind of kinds; track kind) {
                <mat-option [value]="kind">
                  <mat-icon [pulpeFinancialKind]="kind">
                    {{ kind | transactionIcon }}
                  </mat-icon>
                  <span>{{ kind | transactionLabel }}</span>
                </mat-option>
              }
            </mat-select>
            @if (kindErrors().required) {
              <mat-error>{{
                'budget.forecastTypeRequired' | transloco
              }}</mat-error>
            }
          </mat-form-field>

          @if (model().kind === 'saving') {
            <pulpe-savings-goal-picker-field
              [value]="model().savingsGoalId"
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
              [amount]="model().money.amount"
              [counterpartId]="model().assetId"
              (convert)="setKind('expense')"
            />
          }
          <pulpe-account-picker-field
            [value]="model().accountId"
            [errorKey]="accountErrorKey()"
            (valueChanged)="setAccount($event)"
          />
          <pulpe-movement-effect-block [templateEffect]="effect()" />
          <pulpe-tag-picker [control]="addForm.tagIds" />
        </div>
      </div>
    </mat-dialog-content>

    @if (conversionError()) {
      <p role="alert" class="text-error text-body-small px-6 pb-2">
        {{ 'common.conversionError' | transloco }}
      </p>
    }
    <mat-dialog-actions align="end">
      <button
        matButton
        (click)="handleCancel()"
        data-testid="cancel-edit-template-line"
      >
        {{ 'common.cancel' | transloco }}
      </button>
      <button
        matButton="filled"
        color="primary"
        (click)="handleSubmit()"
        [disabled]="!canSubmit()"
        [attr.aria-describedby]="effectBlockId"
        data-testid="save-edit-template-line"
      >
        <mat-icon>{{ submitIcon() }}</mat-icon>
        {{ submitLabelKey() | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditTemplateLineDialog {
  readonly #dialogRef = inject(
    MatDialogRef<EditTemplateLineDialog, TemplateLineFormInput>,
  );
  readonly #data = inject<EditTemplateLineDialogData>(MAT_DIALOG_DATA);
  readonly #settings = inject(UserSettingsStore);
  readonly #converter = inject(CurrencyConverterService);
  readonly #logger = inject(Logger);
  readonly #staleRateNotifier = inject(StaleRateNotifier);
  readonly #initialAccountId = injectInitialAccountId();
  readonly #isAssetLinkEnabled = inject(PostHogService).isFeatureEnabled(
    FEATURE_FLAGS.NET_WORTH,
  );

  protected readonly kinds = TRANSACTION_KINDS;
  protected readonly isEditMode = computed(() => this.#data.line != null);
  protected readonly mode = computed(() =>
    this.#data.line ? ('edit' as const) : ('create' as const),
  );
  protected readonly originalCurrency = computed(
    () => this.#data.line?.originalCurrency ?? null,
  );

  protected readonly model = signal<EditTemplateLineModel>({
    name: this.#data.line?.name ?? '',
    money: this.#computeInitialSlice(),
    kind: (this.#data.line?.kind ?? 'expense') as TransactionKind,
    tagIds: this.#data.line?.tagIds ?? [],
    savingsGoalId: this.#data.line?.savingsGoalId ?? null,
    assetId: this.#data.line?.assetId ?? null,
    // A new line starts on the default account; an existing one on its own.
    accountId: this.#data.line
      ? (this.#data.line.accountId ?? null)
      : this.#initialAccountId(),
  });

  protected readonly effectBlockId = MOVEMENT_EFFECT_BLOCK_ID;
  readonly #template = inject(TemplateDetailsStore, { optional: true });
  readonly #baseAmount = injectBaseAmount(() => this.model().money);
  protected readonly effect = injectTemplateLineEffect(() => {
    const store = this.#template;
    const amount = this.#baseAmount();
    if (!store || amount === null) return null;
    const stored = this.#data.line;
    const { kind, accountId } = this.model();
    return {
      lines: store.allLines(),
      sectionAccountIds: store.separatedAccounts().map((s) => s.accountId),
      before: stored
        ? {
            id: stored.id,
            kind: stored.kind,
            amount: stored.amount,
            accountId: stored.accountId ?? null,
          }
        : null,
      after: { kind, amount, accountId },
    };
  });

  protected readonly addForm = form(this.model, (path) => {
    required(path.name, { message: 'budget.forecastNameRequired' });
    minLength(path.name, 2, { message: 'budget.forecastNameMinLength' });
    applyAmountValidators(path.money);
    required(path.kind, { message: 'budget.forecastTypeRequired' });
  });

  protected readonly nameErrors = touchedFieldErrors(
    () => this.addForm.name,
    'required',
    'minLength',
  );
  protected readonly kindErrors = touchedFieldErrors(
    () => this.addForm.kind,
    'required',
  );

  protected readonly conversionError = signal(false);
  protected readonly isSubmitting = signal(false);
  // « Compte » and the link cannot name the same element.
  protected readonly accountErrorKey = computed(() => {
    const { accountId, assetId } = this.model();
    return accountId !== null && accountId === assetId
      ? 'netWorth.account.sameAsLink'
      : null;
  });
  protected readonly canSubmit = computed(
    () =>
      this.addForm().valid() &&
      !this.isSubmitting() &&
      this.accountErrorKey() === null,
  );

  // Picking the link on the account a new line started on frees the account
  // rather than blocking a form the user did not get wrong (CA45). An account
  // picked by hand stays, and the CA25 message asks for another one.
  protected setAssetLink(assetId: string | null): void {
    this.model.update((m) => ({
      ...m,
      assetId,
      accountId:
        !this.isEditMode() &&
        m.accountId === assetId &&
        m.accountId === this.#initialAccountId()
          ? null
          : m.accountId,
    }));
  }

  readonly #keptCounterpart = injectKeptCounterpart();
  #previousKind = this.#data.line?.kind ?? 'expense';

  protected onKindChange(kind: TransactionKind): void {
    const from = this.#previousKind;
    this.#previousKind = kind;
    this.model.update((model) => ({
      ...model,
      assetId: this.#keptCounterpart({
        from: { kind: from, counterpartId: model.assetId },
        to: { kind, accountId: model.accountId },
        stored: this.#stored(),
      }),
    }));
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
        stored: this.#stored(),
      }),
    }));
  }

  #stored() {
    const line = this.#data.line;
    return line
      ? {
          kind: line.kind,
          accountId: line.accountId ?? null,
          counterpartId: line.assetId,
        }
      : null;
  }

  protected readonly submitIcon = computed(() =>
    this.isEditMode() ? 'save' : 'add',
  );
  protected readonly submitLabelKey = computed(() =>
    this.isEditMode() ? 'common.save' : 'common.add',
  );

  #computeInitialSlice(): AmountFormSlice {
    const line = this.#data.line;
    const userCurrency = this.#settings.currency();
    if (!line) return createAmountSlice({ initialCurrency: userCurrency });

    return createInitialAmountSlice({
      isPickerVisible: isCurrencyPickerVisible({
        originalCurrency: line.originalCurrency ?? null,
        userCurrency,
      }),
      originalAmount: line.originalAmount,
      originalCurrency: line.originalCurrency,
      fallbackAmount: line.amount,
      userCurrency,
    });
  }

  async handleSubmit(): Promise<void> {
    await runFormSubmit({
      form: this.addForm,
      isSubmitting: this.isSubmitting,
      conversionError: this.conversionError,
      prepare: () => {
        const m = this.model();
        return {
          amountSlice: m.money,
          targetCurrency: this.#settings.currency(),
          converter: this.#converter,
          logger: this.#logger,
          build: (amount, metadata): TemplateLineFormInput =>
            editTemplateLineFromFormSchema.parse({
              name: m.name,
              amount,
              kind: m.kind,
              tagIds: m.tagIds,
              savingsGoalId: m.kind === 'saving' ? m.savingsGoalId : null,
              assetId: this.#isAssetLinkEnabled ? m.assetId : undefined,
              accountId: this.#isAssetLinkEnabled ? m.accountId : undefined,
              conversion: metadata,
            }),
        };
      },
      onSuccess: (value, outcome) => {
        this.#staleRateNotifier.notify(outcome);
        this.#dialogRef.close(value);
      },
    });
  }

  handleCancel(): void {
    this.#dialogRef.close();
  }
}
