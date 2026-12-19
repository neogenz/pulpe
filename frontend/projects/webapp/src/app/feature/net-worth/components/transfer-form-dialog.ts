import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { formatDate, isSameDay, startOfDay } from 'date-fns';
import { cachedResource } from 'ngx-ziflux';
import { map } from 'rxjs';
import {
  getBudgetPeriodForDate,
  isAccountOffered,
  isCrossSideTransfer,
  keptTransferTo,
  movementEffect,
  nameStartsWithVowel,
  separatedAccountIds,
  transferEffect,
  transferToHint,
  type AccountListRequest,
  type AssetHistoryTransfer,
  type AssetTransferCreate,
  type AssetTransferUpdate,
  type TransactionCreate,
  type TransactionKind,
  type TransferItem,
} from 'pulpe-shared';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { BudgetApi, toBudgetDetailsViewModel } from '@core/budget';
import {
  CurrencyConverterService,
  injectLiveConversionPreview,
  StaleRateNotifier,
  type CurrencyMetadata,
} from '@core/currency';
import { dateFnsLocaleFor } from '@core/locale';
import { UserSettingsStore } from '@core/user-settings';
import { AccountPickerField } from '@pattern/account-picker/account-picker-field';
import { MovementEffectBlock } from '@pattern/movement-effect/movement-effect-block';
import { CurrencyInput } from '@ui/currency-input';
import { DialogScrollEdges } from '@ui/dialogs/dialog-scroll-edges';
import { TransactionLabelPipe } from '@ui/transaction-display';
import { transferLabelKey } from './transfer-label';
import type { TransferWrite } from '../services/net-worth-store';

export type TransferFormDialogData = {
  isFullScreen?: boolean;
  /** Writes the transfer; the sheet stays open, with what was typed, until it answers `true`. */
  save: (write: TransferWrite) => Promise<boolean>;
} & (
  | { fromId: string; transfer?: undefined }
  | { transfer: AssetHistoryTransfer; fromId?: undefined }
);

/**
 * Notes, edits or deletes a transfer between two of my accounts, or edits the
 * amount of a « Création de … » line. The lists, the sentence under « Vers »
 * and the effect all come from the shared calculators: nothing is filtered or
 * summed here.
 */
@Component({
  selector: 'pulpe-transfer-form-dialog',
  imports: [
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatDatepickerModule,
    MatIconModule,
    TranslocoPipe,
    TransactionLabelPipe,
    CurrencyInput,
    AccountPickerField,
    MovementEffectBlock,
    DialogScrollEdges,
  ],
  host: { 'data-testid': 'transfer-form-dialog' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="flex items-start justify-between gap-2">
      <div class="flex flex-col">
        <h2
          mat-dialog-title
          class="ph-no-capture text-headline-small"
          data-testid="transfer-title"
        >
          {{ title() | transloco: titleParams() }}
        </h2>
        @if (!isCreationLine && !isConfirmingDelete()) {
          <p
            class="m-0 px-6 text-body-medium text-on-surface-variant"
            data-testid="transfer-subtitle"
          >
            {{ 'netWorth.transfer.subtitle' | transloco }}
          </p>
        }
      </div>
      @if (isFullScreen) {
        <button
          matIconButton
          class="mt-3 mr-3 shrink-0"
          [disabled]="isSaving()"
          [disabledInteractive]="true"
          (click)="cancel()"
          [attr.aria-label]="'common.close' | transloco"
          data-testid="transfer-close-button"
        >
          <mat-icon aria-hidden="true">close</mat-icon>
        </button>
      }
    </header>

    <mat-dialog-content pulpeScrollEdges>
      <div class="flex flex-col gap-5 pt-4 pb-2">
        @if (isConfirmingDelete()) {
          <pulpe-movement-effect-block [effect]="deleteEffect()" />
        } @else {
          <pulpe-currency-input
            [label]="'netWorth.transfer.amount' | transloco"
            [value]="amount()"
            (valueChange)="amount.set($event)"
            [currency]="currency()"
            [autoFocus]="false"
            testId="transfer-amount-input"
          />

          <mat-form-field
            appearance="outline"
            subscriptSizing="dynamic"
            class="w-full"
          >
            <mat-label>{{ 'netWorth.transfer.date' | transloco }}</mat-label>
            <input
              matInput
              readonly
              [matDatepicker]="picker"
              [max]="today"
              [value]="date()"
              [disabled]="isCreationLine"
              (dateChange)="date.set($event.value ?? date())"
              data-testid="transfer-date-input"
            />
            <mat-datepicker-toggle
              matIconSuffix
              [for]="picker"
              [disabled]="isCreationLine"
              [attr.aria-label]="'transactionForm.openCalendar' | transloco"
            />
            <mat-datepicker #picker />
          </mat-form-field>

          @if (areAccountsLocked()) {
            @for (end of lockedEnds(); track end.testId) {
              <mat-form-field
                appearance="outline"
                subscriptSizing="dynamic"
                class="w-full"
              >
                <mat-label>{{ end.labelKey | transloco }}</mat-label>
                <input
                  matInput
                  readonly
                  disabled
                  class="ph-no-capture"
                  [value]="
                    end.name ?? ('netWorth.transfer.deletedAccount' | transloco)
                  "
                  [attr.data-testid]="end.testId"
                />
              </mat-form-field>
            }
          } @else {
            <pulpe-account-picker-field
              [value]="fromId()"
              [request]="fromRequest()"
              [noneKey]="null"
              labelKey="netWorth.transfer.from"
              testId="transfer-from"
              (valueChanged)="setFrom($event)"
            />
            <div class="-my-3 flex justify-center">
              <button
                type="button"
                matIconButton
                (click)="swap()"
                [disabled]="isSaving() || !canSwap()"
                [attr.aria-label]="'netWorth.transfer.swap' | transloco"
                data-testid="transfer-swap-button"
              >
                <mat-icon aria-hidden="true">swap_vert</mat-icon>
              </button>
            </div>
            <pulpe-account-picker-field
              [value]="toId()"
              [request]="toRequest()"
              [noneKey]="null"
              emptyKey="netWorth.transfer.empty"
              labelKey="netWorth.transfer.to"
              testId="transfer-to"
              (valueChanged)="setTo($event)"
            />
            @if (hint(); as hint) {
              <p
                class="ph-no-capture m-0 text-body-small text-on-surface-variant"
                data-testid="transfer-hint"
              >
                {{ hint.key | transloco: hint.params }}
              </p>
            }
          }

          @if (isCrossSide()) {
            @if (isBudgetToSeparated()) {
              <div class="flex flex-col gap-2">
                <span class="text-body-small text-on-surface-variant">
                  {{ 'netWorth.transfer.countedAs' | transloco }}
                </span>
                <mat-button-toggle-group
                  [value]="crossSideKind()"
                  (change)="crossSideKind.set($event.value)"
                  hideSingleSelectionIndicator
                  [attr.aria-label]="'netWorth.transfer.countedAs' | transloco"
                  class="w-full"
                  data-testid="transfer-kind-toggle"
                >
                  <mat-button-toggle
                    value="saving"
                    class="flex-1"
                    data-testid="transfer-kind-saving"
                  >
                    {{ 'saving' | transactionLabel }}
                  </mat-button-toggle>
                  <mat-button-toggle
                    value="expense"
                    class="flex-1"
                    data-testid="transfer-kind-expense"
                  >
                    {{ 'expense' | transactionLabel }}
                  </mat-button-toggle>
                </mat-button-toggle-group>
              </div>
            }

            <mat-form-field
              appearance="outline"
              subscriptSizing="dynamic"
              class="w-full"
            >
              <mat-label>{{
                'netWorth.transfer.description' | transloco
              }}</mat-label>
              <input
                matInput
                [attr.maxlength]="descriptionMaxLength"
                class="ph-no-capture"
                [value]="description()"
                (input)="onDescriptionInput($event)"
                data-testid="transfer-description-input"
              />
              @if (isDescriptionTooLong()) {
                <mat-hint
                  class="text-error"
                  data-testid="transfer-description-too-long"
                >
                  {{ 'budget.descriptionMaxLength' | transloco }}
                </mat-hint>
              }
            </mat-form-field>

            @if (isBudgetsLoadError()) {
              <div
                role="alert"
                class="flex items-center justify-between gap-2"
                data-testid="transfer-budgets-load-error"
              >
                <p class="m-0 text-body-small text-error">
                  {{ 'budget.loadBudgetsError' | transloco }}
                </p>
                <button
                  matButton
                  type="button"
                  (click)="reloadBudgets()"
                  data-testid="transfer-budgets-retry-button"
                >
                  {{ 'common.retry' | transloco }}
                </button>
              </div>
            }
            @if (isMissingBudget()) {
              <p
                role="alert"
                class="m-0 text-body-small text-error"
                data-testid="transfer-missing-budget-error"
              >
                {{
                  'netWorth.transfer.missingBudget'
                    | transloco: { month: targetMonthLabel() }
                }}
              </p>
            }
            @if (isFxUnavailable() || fxSubmitError()) {
              <p
                role="alert"
                class="m-0 text-body-small text-error"
                data-testid="transfer-fx-error"
              >
                {{
                  'netWorth.transfer.fxUnavailable'
                    | transloco: { from: currency(), to: baseCurrency() }
                }}
              </p>
            }
          }

          <pulpe-movement-effect-block
            [effect]="effect()"
            [isIncome]="isCrossSide() && !isBudgetToSeparated()"
            [countedAs]="isBudgetToSeparated() ? crossSideKind() : null"
            [monthLabel]="
              isCrossSide() && targetBudget() ? targetMonthLabel() : null
            "
          />
        }
      </div>
    </mat-dialog-content>

    <mat-dialog-actions align="end" class="gap-2">
      @if (isConfirmingDelete()) {
        <button
          matButton
          [disabled]="isSaving()"
          [disabledInteractive]="true"
          (click)="setConfirmingDelete(false)"
          data-testid="transfer-delete-back-button"
        >
          {{ 'common.cancel' | transloco }}
        </button>
        <button
          #deleteConfirm
          matButton="filled"
          class="warn-theme"
          [disabled]="isSaving()"
          [disabledInteractive]="true"
          (click)="confirmDelete()"
          data-testid="transfer-delete-confirm-button"
        >
          {{ 'common.delete' | transloco }}
        </button>
      } @else {
        @if (isEdit) {
          <button
            #deleteStart
            matButton
            class="mr-auto warn-theme"
            [disabled]="isSaving()"
            [disabledInteractive]="true"
            (click)="setConfirmingDelete(true)"
            data-testid="transfer-delete-button"
          >
            {{
              (isCreationLine
                ? 'netWorth.transfer.deleteLine'
                : 'netWorth.transfer.delete'
              ) | transloco
            }}
          </button>
        }
        <button
          matButton
          [disabled]="isSaving()"
          [disabledInteractive]="true"
          (click)="cancel()"
          data-testid="transfer-cancel-button"
        >
          {{ 'common.cancel' | transloco }}
        </button>
        <button
          matButton="filled"
          [disabled]="!canSubmit() || isSaving()"
          [disabledInteractive]="true"
          (click)="submit()"
          data-testid="transfer-submit-button"
        >
          {{
            (isEdit ? 'common.save' : 'netWorth.transfer.submit') | transloco
          }}
        </button>
      }
    </mat-dialog-actions>
  `,
  styles: `
    :host-context(.full-screen-dialog) {
      display: flex;
      flex-direction: column;
      height: 100%;
      mat-dialog-content {
        flex: 1;
        max-height: none;
      }
    }
  `,
})
export class TransferFormDialog {
  readonly #dialogRef = inject(MatDialogRef<TransferFormDialog>);
  readonly #data = inject<TransferFormDialogData>(MAT_DIALOG_DATA);
  readonly #netWorth = injectNetWorthResource();
  readonly #budgetApi = inject(BudgetApi);
  readonly #settings = inject(UserSettingsStore);
  readonly #converter = inject(CurrencyConverterService);
  readonly #staleRateNotifier = inject(StaleRateNotifier);
  readonly #transloco = inject(TranslocoService);
  protected readonly baseCurrency = this.#settings.currency;

  protected readonly isFullScreen = this.#data.isFullScreen === true;
  readonly #stored = this.#data.transfer ?? null;
  protected readonly isEdit = this.#stored !== null;
  protected readonly isCreationLine = this.#stored?.isCreation === true;
  protected readonly today = new Date();

  readonly #assets = computed(() => this.#netWorth.value()?.assets ?? []);

  protected readonly amount = signal<number | null>(
    this.#stored?.amount ?? null,
  );
  protected readonly date = signal(
    this.#stored ? new Date(this.#stored.transferredAt) : this.today,
  );
  protected readonly fromId = signal<string | null>(
    this.#stored?.fromAssetId ?? this.#data.fromId ?? null,
  );
  // `undefined` until the user picks one: « Vers » then follows « De ».
  protected readonly toChoice = signal<string | null | undefined>(
    this.#stored ? this.#stored.toAssetId : undefined,
  );
  protected readonly crossSideKind = signal<'saving' | 'expense'>('saving');
  readonly #customDescription = signal<string | null>(null);
  protected readonly fxSubmitError = signal(false);
  protected readonly isConfirmingDelete = signal(false);
  protected readonly isSaving = signal(false);
  protected readonly descriptionMaxLength = 100;
  // One per dialog and reused on retry: a write whose answer was lost lands only once.
  readonly #crossSideTransactionId = crypto.randomUUID();
  readonly #injector = inject(Injector);
  private readonly deleteConfirm = viewChild('deleteConfirm', {
    read: ElementRef,
  });
  private readonly deleteStart = viewChild('deleteStart', { read: ElementRef });

  // The focused button leaves the DOM with the swap: hand the focus to its successor.
  protected setConfirmingDelete(value: boolean): void {
    if (this.isSaving()) return;
    this.isConfirmingDelete.set(value);
    afterNextRender(
      () =>
        (value
          ? this.deleteConfirm()
          : this.deleteStart()
        )?.nativeElement.focus(),
      { injector: this.#injector },
    );
  }

  protected readonly toId = computed(() => {
    const choice = this.toChoice();
    return choice !== undefined
      ? choice
      : keptTransferTo(this.#assets(), {
          fromId: this.fromId(),
          toId: null,
          previousFromId: null,
          allowCrossSide: !this.isEdit,
        });
  });

  readonly #storedPair = this.#stored && {
    fromId: this.#stored.fromAssetId,
    toId: this.#stored.toAssetId,
  };

  protected readonly fromRequest = computed(
    (): AccountListRequest => ({
      list: 'transferFrom',
      selectedId: this.#storedPair?.fromId,
    }),
  );
  protected readonly toRequest = computed(
    (): AccountListRequest => ({
      list: 'transferTo',
      fromId: this.fromId(),
      selectedId:
        this.fromId() === this.#storedPair?.fromId
          ? this.#storedPair?.toId
          : undefined,
      allowCrossSide: !this.isEdit,
    }),
  );

  // An archived « Vers » stays listed as the stored choice, but « De » never offers it.
  protected readonly canSwap = computed(() => {
    const toId = this.toId();
    return (
      this.fromId() !== null &&
      toId !== null &&
      isAccountOffered(this.#assets(), this.fromRequest(), toId)
    );
  });

  protected readonly isCrossSide = computed(
    () =>
      !this.isEdit &&
      isCrossSideTransfer(this.#assets(), this.fromId(), this.toId()),
  );

  protected readonly isBudgetToSeparated = computed(() => {
    if (!this.isCrossSide()) return false;
    const from = this.#assets().find((asset) => asset.id === this.fromId());
    return from !== undefined && !from.separatedFromBudget;
  });

  readonly #effectiveCrossSideKind = computed<TransactionKind>(() =>
    this.isBudgetToSeparated() ? this.crossSideKind() : 'income',
  );

  // An account name may be as long as a movement name: the prefix alone can overflow it.
  readonly #defaultDescription = computed(() => {
    const assets = this.#assets();
    if (this.isBudgetToSeparated()) {
      const toName =
        assets.find((asset) => asset.id === this.toId())?.name ?? '';
      return toName
        ? this.#transloco
            .translate('netWorth.transfer.label.to', { name: toName })
            .slice(0, this.descriptionMaxLength)
        : '';
    }
    const fromName =
      assets.find((asset) => asset.id === this.fromId())?.name ?? '';
    if (!fromName) return '';
    const key = nameStartsWithVowel(fromName)
      ? 'netWorth.transfer.label.fromElided'
      : 'netWorth.transfer.label.from';
    return this.#transloco
      .translate(key, { name: fromName })
      .slice(0, this.descriptionMaxLength);
  });

  protected readonly description = computed(
    () => this.#customDescription() ?? this.#defaultDescription(),
  );

  protected readonly isDescriptionTooLong = computed(
    () => this.description().trim().length > this.descriptionMaxLength,
  );

  readonly #targetPeriod = computed(() =>
    getBudgetPeriodForDate(this.date(), this.#settings.payDayOfMonth()),
  );

  protected readonly targetMonthLabel = computed(() => {
    const { year, month } = this.#targetPeriod();
    return formatDate(new Date(year, month - 1, 1), 'MMMM yyyy', {
      locale: dateFnsLocaleFor(this.#settings.locale(), this.baseCurrency()),
    });
  });

  readonly #budgetsResource = cachedResource({
    cache: this.#budgetApi.cache,
    cacheKey: ['budget', 'list'],
    params: () => (this.isCrossSide() ? {} : undefined),
    loader: () => this.#budgetApi.getAllBudgets$(),
  });

  protected readonly targetBudget = computed(() => {
    if (!this.isCrossSide()) return null;
    const { month, year } = this.#targetPeriod();
    return (
      this.#budgetsResource
        .value()
        ?.find((budget) => budget.month === month && budget.year === year) ??
      null
    );
  });

  protected readonly isMissingBudget = computed(
    () =>
      this.isCrossSide() &&
      this.#budgetsResource.hasValue() &&
      this.targetBudget() === null,
  );

  protected readonly isBudgetsLoadError = computed(
    () =>
      this.isCrossSide() &&
      !this.#budgetsResource.hasValue() &&
      this.#budgetsResource.error() !== undefined,
  );

  protected reloadBudgets(): void {
    this.#budgetsResource.reload();
  }

  readonly #targetBudgetDetails = cachedResource({
    cache: this.#budgetApi.cache,
    cacheKey: ({ id }: { id: string }) => ['budget', 'details', id],
    params: () => {
      const budget = this.targetBudget();
      return this.isCrossSide() && budget ? { id: budget.id } : undefined;
    },
    loader: ({ params }) =>
      this.#budgetApi
        .getBudgetWithDetails$(params.id)
        .pipe(map(toBudgetDetailsViewModel)),
  });

  readonly #fxPreview = injectLiveConversionPreview(
    computed(() => (this.isCrossSide() ? this.amount() : null)),
    computed(() => (this.isCrossSide() ? this.currency() : null)),
    this.baseCurrency,
  );

  readonly #needsFx = computed(
    () => this.isCrossSide() && this.currency() !== this.baseCurrency(),
  );

  protected readonly isFxUnavailable = computed(
    () =>
      this.#needsFx() &&
      (this.amount() ?? 0) > 0 &&
      this.#fxPreview().status === 'error',
  );

  readonly #crossSideBaseAmount = computed(() => {
    const amount = this.amount();
    if (amount === null || amount <= 0) return null;
    if (!this.#needsFx()) return amount;
    const preview = this.#fxPreview();
    return preview.status === 'ready' || preview.status === 'fallback'
      ? (preview.convertedAmount ?? null)
      : null;
  });

  /** A creation line, or one whose other account was deleted, only changes its amount and date. */
  protected readonly areAccountsLocked = computed(
    () =>
      this.isCreationLine ||
      (this.#stored !== null &&
        (this.#stored.fromAssetId === null || this.#stored.toAssetId === null)),
  );

  protected readonly lockedEnds = computed(() => {
    const stored = this.#stored;
    if (!stored) return [];
    const name = (id: string | null) =>
      this.#assets().find((asset) => asset.id === id)?.name ?? null;
    return [
      {
        labelKey: 'netWorth.transfer.from',
        testId: 'transfer-from-readonly',
        name: name(stored.fromAssetId),
      },
      {
        labelKey: 'netWorth.transfer.to',
        testId: 'transfer-to-readonly',
        name: name(stored.toAssetId),
      },
    ];
  });

  protected readonly currency = computed(
    () =>
      this.#assets().find(
        (asset) => asset.id === (this.fromId() ?? this.toId()),
      )?.currency ?? this.baseCurrency(),
  );

  protected readonly title = computed(() => {
    if (this.isConfirmingDelete()) {
      return this.isCreationLine
        ? 'netWorth.transfer.deleteLineTitle'
        : 'netWorth.transfer.deleteTitle';
    }
    if (!this.#stored) return 'netWorth.transfer.title';
    return this.isCreationLine
      ? transferLabelKey(this.#stored.label)
      : 'netWorth.transfer.editTitle';
  });
  protected readonly titleParams = computed(() => ({
    name: this.#stored?.label.name ?? '',
  }));

  protected readonly hint = computed(() => {
    if (this.areAccountsLocked()) return null;
    const hint = transferToHint(this.#assets(), this.fromId(), !this.isEdit);
    if (hint === null) return null;
    const from = this.#assets().find((asset) => asset.id === this.fromId());
    const elided =
      hint.kind === 'budgetNotOffered' && nameStartsWithVowel(from?.name ?? '')
        ? 'Elided'
        : '';
    return {
      key: `netWorth.transfer.hint.${hint.kind}${elided}`,
      params: {
        name: from?.name ?? '',
        currency: hint.kind === 'noOtherInCurrency' ? hint.currency : '',
      },
    };
  });

  /** Another day than the stored one, or any day of a new transfer: today sends nothing. */
  readonly #isDayChanged = computed(
    () =>
      this.#stored === null ||
      !isSameDay(this.date(), new Date(this.#stored.transferredAt)),
  );
  readonly #isToday = computed(() => isSameDay(this.date(), this.today));

  /** A past day is its start in the device zone; today keeps the stored instant or is now. */
  readonly #instant = computed(() => {
    if (!this.#isDayChanged() && this.#stored)
      return this.#stored.transferredAt;
    return this.#isToday()
      ? this.today.toISOString()
      : startOfDay(this.date()).toISOString();
  });

  readonly #storedItem = computed((): TransferItem | null =>
    this.#stored
      ? {
          id: this.#stored.id,
          fromAssetId: this.#stored.fromAssetId,
          toAssetId: this.#stored.toAssetId,
          amount: this.#stored.amount,
          transferredAt: this.#stored.transferredAt,
          isCreation: this.#stored.isCreation,
        }
      : null,
  );

  protected readonly effect = computed(() => {
    const worth = this.#netWorth.value();
    const amount = this.amount();
    const toId = this.toId();
    if (!worth || amount === null || (toId === null && !this.#stored)) {
      return null;
    }
    if (this.isCrossSide()) {
      const details = this.#targetBudgetDetails.value();
      const baseAmount = this.#crossSideBaseAmount();
      if (!details || baseAmount === null) return null;
      const sections = details.separatedAccounts;
      const fromId = this.fromId();
      if (!fromId || !toId) return null;
      const budgetAccountId = this.isBudgetToSeparated() ? fromId : toId;
      const separatedAccountId = this.isBudgetToSeparated() ? toId : fromId;
      return movementEffect({
        ledger: {
          budgetLines: [
            ...details.budgetLines,
            ...sections.flatMap((section) => section.budgetLines),
          ],
          transactions: [
            ...details.transactions,
            ...sections.flatMap((section) => section.transactions),
          ],
          rollover: details.rollover ?? 0,
        },
        separatedIds: new Set([
          ...sections.map((section) => section.accountId),
          ...separatedAccountIds(worth.assets),
        ]),
        accounts: worth.assets,
        rates: worth.rates,
        baseCurrency: this.baseCurrency(),
        before: null,
        after: {
          type: 'transaction',
          kind: this.#effectiveCrossSideKind(),
          amount: baseAmount,
          accountId: budgetAccountId,
          assetId: separatedAccountId,
          checkedAt: this.#instant(),
        },
        now: this.#instant(),
      });
    }
    return transferEffect({
      accounts: worth.assets,
      rates: worth.rates,
      baseCurrency: this.baseCurrency(),
      before: this.#storedItem(),
      after: {
        id: this.#stored?.id,
        fromAssetId: this.fromId(),
        toAssetId: toId,
        amount,
        transferredAt: this.#instant(),
        isCreation: this.isCreationLine,
      },
    });
  });

  protected readonly deleteEffect = computed(() => {
    const worth = this.#netWorth.value();
    if (!worth) return null;
    return transferEffect({
      accounts: worth.assets,
      rates: worth.rates,
      baseCurrency: this.baseCurrency(),
      before: this.#storedItem(),
      after: null,
    });
  });

  protected readonly canSubmit = computed(() => {
    const amount = this.amount();
    if (amount === null || amount <= 0) return false;
    if (
      !this.areAccountsLocked() &&
      (this.fromId() === null || this.toId() === null)
    ) {
      return false;
    }
    if (this.isCrossSide()) {
      if (this.targetBudget() === null) return false;
      if (this.description().trim().length === 0) return false;
      if (this.isDescriptionTooLong()) return false;
      if (this.isFxUnavailable()) return false;
      if (this.#needsFx() && this.#crossSideBaseAmount() === null) {
        return false;
      }
    }
    return true;
  });

  protected onDescriptionInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.#customDescription.set(value);
  }

  protected setTo(next: string | null): void {
    this.toChoice.set(next);
    // A typed description stays across account changes; an emptied one gives the prefilled text back.
    this.#customDescription.update((typed) => (typed?.trim() ? typed : null));
    this.fxSubmitError.set(false);
  }

  protected swap(): void {
    this.setFrom(this.toId());
  }

  /** « De » changed: « Vers » follows (swap, kept or the only account offered). */
  protected setFrom(next: string | null): void {
    const previous = this.fromId();
    if (next === previous) return;
    this.toChoice.set(
      keptTransferTo(this.#assets(), {
        fromId: next,
        toId: this.toId(),
        previousFromId: previous,
        stored: this.#storedPair ?? undefined,
        allowCrossSide: !this.isEdit,
      }),
    );
    this.fromId.set(next);
    // A typed description stays across account changes; an emptied one gives the prefilled text back.
    this.#customDescription.update((typed) => (typed?.trim() ? typed : null));
    this.fxSubmitError.set(false);
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit() || this.isSaving()) return;
    const amount = this.amount() as number;
    const stored = this.#stored;
    const sentAt = this.#isToday()
      ? undefined
      : startOfDay(this.date()).toISOString();
    if (!stored) {
      if (this.isCrossSide()) {
        const budget = this.targetBudget();
        const fromId = this.fromId();
        const toId = this.toId();
        if (!budget || !fromId || !toId) return;
        this.fxSubmitError.set(false);
        let finalAmount = amount;
        let fxMetadata: CurrencyMetadata | null = null;
        if (this.#needsFx()) {
          this.isSaving.set(true);
          this.#dialogRef.disableClose = true;
          try {
            const conversion = await this.#converter.convertWithMetadata(
              amount,
              this.currency(),
              this.baseCurrency(),
            );
            finalAmount = conversion.convertedAmount;
            fxMetadata = conversion.metadata;
            if (conversion.fromFallback && conversion.cachedDate) {
              this.#staleRateNotifier.notify({
                status: 'ok',
                value: finalAmount,
                rateInfo: {
                  fromFallback: true,
                  cachedDate: conversion.cachedDate,
                },
              });
            }
          } catch {
            this.isSaving.set(false);
            this.#dialogRef.disableClose = false;
            this.fxSubmitError.set(true);
            return;
          }
          this.isSaving.set(false);
          this.#dialogRef.disableClose = false;
        }
        const instant = this.#isToday()
          ? new Date().toISOString()
          : startOfDay(this.date()).toISOString();
        const budgetAccountId = this.isBudgetToSeparated() ? fromId : toId;
        const separatedAccountId = this.isBudgetToSeparated() ? toId : fromId;
        const transaction: TransactionCreate = {
          id: this.#crossSideTransactionId,
          budgetId: budget.id,
          name: this.description().trim(),
          amount: finalAmount,
          kind: this.#effectiveCrossSideKind(),
          accountId: budgetAccountId,
          assetId: separatedAccountId,
          transactionDate: instant,
          checkedAt: instant,
          ...(fxMetadata ?? {}),
        };
        await this.#save({ kind: 'createCrossSide', transaction });
        return;
      }
      const transfer: AssetTransferCreate = {
        fromAssetId: this.fromId() as string,
        toAssetId: this.toId() as string,
        amount,
        ...(sentAt && { transferredAt: sentAt }),
      };
      await this.#save({ kind: 'create', transfer });
      return;
    }
    const updates: AssetTransferUpdate = {
      ...(amount !== stored.amount && { amount }),
      ...(this.fromId() !== stored.fromAssetId &&
        !this.areAccountsLocked() && { fromAssetId: this.fromId() as string }),
      ...(this.toId() !== stored.toAssetId &&
        !this.areAccountsLocked() && { toAssetId: this.toId() as string }),
      ...(this.#isDayChanged() && { transferredAt: sentAt ?? null }),
    };
    if (Object.keys(updates).length === 0) this.#dialogRef.close();
    else await this.#save({ kind: 'update', id: stored.id, updates });
  }

  protected async confirmDelete(): Promise<void> {
    if (this.#stored) await this.#save({ kind: 'delete', id: this.#stored.id });
  }

  // `disabledInteractive` keeps the keyboard focus on a busy button but lets its clicks
  // through, and the sheet still takes clicks while it fades out: this check stops a
  // second write, so it stays up once saved. Leaving is blocked meanwhile (Annuler,
  // Échap, the backdrop): the write would land after the user thought it cancelled.
  async #save(write: TransferWrite): Promise<void> {
    if (this.isSaving()) return;
    this.isSaving.set(true);
    this.#dialogRef.disableClose = true;
    let isSaved = false;
    try {
      isSaved = await this.#data.save(write);
    } finally {
      this.isSaving.set(isSaved);
      this.#dialogRef.disableClose = isSaved;
    }
    if (isSaved) this.#dialogRef.close();
  }

  protected cancel(): void {
    if (!this.isSaving()) this.#dialogRef.close();
  }
}
