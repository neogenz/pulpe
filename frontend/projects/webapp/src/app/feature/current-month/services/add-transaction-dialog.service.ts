import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { inject, Service } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { TranslocoService } from '@jsverse/transloco';
import { confirm } from '@ui/dialogs/confirmation-dialog';
import { firstValueFrom } from 'rxjs';
import { AddTransactionBottomSheet } from '../components/add-transaction-bottom-sheet';
import { AddTransactionDialog } from '../components/add-transaction-dialog';
import type { TransactionFormData } from '../components/add-transaction-form';
import type { AddTransactionShellData } from '../components/add-transaction-shell-data';

@Service({ autoProvided: false })
export class AddTransactionDialogService {
  readonly #breakpointObserver = inject(BreakpointObserver);
  readonly #bottomSheet = inject(MatBottomSheet);
  readonly #dialog = inject(MatDialog);
  readonly #transloco = inject(TranslocoService);

  /**
   * Closes only once the write is accepted: `persist` returns the reason of a
   * refusal, or `null`, and the form holds the only copy of what was typed.
   */
  async open(
    persist: (transaction: TransactionFormData) => Promise<string | null>,
    effectMonth: AddTransactionShellData['effectMonth'],
  ): Promise<TransactionFormData | undefined> {
    // `confirmDiscard` is passed as data: this service imports the dialog and
    // the sheet to open them, so either one injecting it back would close an
    // import cycle.
    const data = {
      persist,
      effectMonth,
      confirmDiscard: () => this.confirmDiscard(),
    } satisfies AddTransactionShellData;

    if (this.#breakpointObserver.isMatched(Breakpoints.Handset)) {
      const bottomSheetRef = this.#bottomSheet.open(AddTransactionBottomSheet, {
        data,
        autoFocus: '[inputmode="decimal"]',
        // Both shells ask for confirmation themselves on Escape or a click
        // outside, which they can only do if Material does not close first.
        disableClose: true,
      });
      return firstValueFrom(bottomSheetRef.afterDismissed());
    }

    const dialogRef = this.#dialog.open(AddTransactionDialog, {
      data,
      width: '720px',
      maxWidth: 'calc(100vw - 48px)',
      panelClass: 'add-transaction-dialog',
      autoFocus: '[inputmode="decimal"]',
      disableClose: true,
    });
    return firstValueFrom(dialogRef.afterClosed());
  }

  /**
   * True when the user agrees to lose what was typed: the form keeps no draft.
   */
  async confirmDiscard(): Promise<boolean> {
    return confirm(this.#dialog, {
      title: this.#transloco.translate(
        'currentMonth.addTransactionDiscardTitle',
      ),
      message: this.#transloco.translate(
        'currentMonth.addTransactionDiscardMessage',
      ),
      confirmText: this.#transloco.translate(
        'currentMonth.addTransactionDiscardConfirm',
      ),
      cancelText: this.#transloco.translate(
        'currentMonth.addTransactionDiscardCancel',
      ),
      confirmColor: 'warn',
    });
  }
}
