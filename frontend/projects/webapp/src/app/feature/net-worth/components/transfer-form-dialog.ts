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
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';
import { isSameDay, startOfDay } from 'date-fns';
import {
  keptTransferTo,
  nameStartsWithVowel,
  transferEffect,
  transferToHint,
  type AccountListRequest,
  type AssetHistoryTransfer,
  type AssetTransferCreate,
  type AssetTransferUpdate,
  type TransferItem,
} from 'pulpe-shared';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { UserSettingsStore } from '@core/user-settings';
import { AccountPickerField } from '@pattern/account-picker/account-picker-field';
import { MovementEffectBlock } from '@pattern/movement-effect/movement-effect-block';
import { CurrencyInput } from '@ui/currency-input';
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
    MatDatepickerModule,
    MatIconModule,
    TranslocoPipe,
    CurrencyInput,
    AccountPickerField,
    MovementEffectBlock,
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

    <mat-dialog-content>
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
            <pulpe-account-picker-field
              [value]="toId()"
              [request]="toRequest()"
              [noneKey]="null"
              emptyKey="netWorth.transfer.empty"
              labelKey="netWorth.transfer.to"
              testId="transfer-to"
              (valueChanged)="toChoice.set($event)"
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

          <pulpe-movement-effect-block [effect]="effect()" />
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
          class="confirm-warn"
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
            class="mr-auto delete-start"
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
    .confirm-warn {
      --mat-button-filled-container-color: var(--mat-sys-error);
      --mat-button-filled-label-text-color: var(--mat-sys-on-error);
    }
    // Material's own label colour wins over a utility class such as text-error.
    .delete-start {
      --mat-button-text-label-text-color: var(--mat-sys-error);
    }
  `,
})
export class TransferFormDialog {
  readonly #dialogRef = inject(MatDialogRef<TransferFormDialog>);
  readonly #data = inject<TransferFormDialogData>(MAT_DIALOG_DATA);
  readonly #netWorth = injectNetWorthResource();
  readonly #baseCurrency = inject(UserSettingsStore).currency;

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
  protected readonly isConfirmingDelete = signal(false);
  protected readonly isSaving = signal(false);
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
    }),
  );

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
      )?.currency ?? this.#baseCurrency(),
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
    const hint = transferToHint(this.#assets(), this.fromId());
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
    return transferEffect({
      accounts: worth.assets,
      rates: worth.rates,
      baseCurrency: this.#baseCurrency(),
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
      baseCurrency: this.#baseCurrency(),
      before: this.#storedItem(),
      after: null,
    });
  });

  protected readonly canSubmit = computed(() => {
    const amount = this.amount();
    return (
      amount !== null &&
      amount > 0 &&
      (this.areAccountsLocked() ||
        (this.fromId() !== null && this.toId() !== null))
    );
  });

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
      }),
    );
    this.fromId.set(next);
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit() || this.isSaving()) return;
    const amount = this.amount() as number;
    const stored = this.#stored;
    const sentAt = this.#isToday()
      ? undefined
      : startOfDay(this.date()).toISOString();
    if (!stored) {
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
