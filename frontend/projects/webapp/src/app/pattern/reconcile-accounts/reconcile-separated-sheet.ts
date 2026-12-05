import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import {
  MAT_BOTTOM_SHEET_DATA,
  MatBottomSheetRef,
} from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import type { Asset, SupportedCurrency } from 'pulpe-shared';

import { money } from './reconcile-compare-step';

export interface SeparatedSheetData {
  /** The separated accounts « Choisir » offers, with their value today. */
  readonly accounts: readonly Asset[];
  readonly chosenIds: readonly string[];
  readonly currency: SupportedCurrency;
}

/** « Choisir »: closes with the ids ticked, in the order of the accounts. */
@Component({
  selector: 'pulpe-reconcile-separated-sheet',
  imports: [MatButtonModule, MatCheckboxModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex flex-col gap-3 p-5"
      data-testid="reconcile-separated-sheet"
    >
      <h2 class="m-0 text-title-large font-bold">
        {{ 'currentMonth.reconcile.accounts.separated.title' | transloco }}
      </h2>
      <p class="m-0 text-sm leading-normal text-on-surface-variant">
        {{ 'currentMonth.reconcile.accounts.separated.hint' | transloco }}
      </p>
      <ul class="m-0 flex list-none flex-col p-0">
        @for (account of data.accounts; track account.id) {
          <li class="flex items-center justify-between gap-3">
            <mat-checkbox
              class="min-w-0 flex-1"
              [checked]="ticked().includes(account.id)"
              (change)="toggle(account.id)"
              [aria-label]="label(account)"
              data-testid="reconcile-separated-option"
            >
              <span class="ph-no-capture break-words">{{ account.name }}</span>
            </mat-checkbox>
            <span
              class="ph-no-capture shrink-0 tabular-nums whitespace-nowrap text-on-surface-variant"
              >{{ money(account.latestValue) }}</span
            >
          </li>
        }
      </ul>
      <button
        matButton="filled"
        type="button"
        class="self-end"
        (click)="confirm()"
        data-testid="reconcile-separated-ok-button"
      >
        {{ 'currentMonth.reconcile.accounts.separated.ok' | transloco }}
      </button>
    </div>
  `,
})
export class ReconcileSeparatedSheet {
  readonly #dialogRef = inject(MatDialogRef, { optional: true });
  readonly #sheetRef = inject(MatBottomSheetRef, { optional: true });
  readonly #transloco = inject(TranslocoService);
  protected readonly data: SeparatedSheetData =
    inject(MAT_DIALOG_DATA, { optional: true }) ??
    inject(MAT_BOTTOM_SHEET_DATA);
  protected readonly ticked = signal(this.data.chosenIds);

  protected money(value: number): string {
    return money(value, this.data.currency);
  }

  protected label(account: Asset): string {
    return this.#transloco.translate(
      'currentMonth.reconcile.accounts.separated.optionLabel',
      { name: account.name, amount: this.money(account.latestValue) },
    );
  }

  protected toggle(id: string): void {
    this.ticked.update((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
    );
  }

  protected confirm(): void {
    const ids = this.data.accounts
      .map(({ id }) => id)
      .filter((id) => this.ticked().includes(id));
    if (this.#dialogRef) this.#dialogRef.close(ids);
    else this.#sheetRef?.dismiss(ids);
  }
}
