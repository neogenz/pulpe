import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { inject, Injector, Service } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import type { Asset, AssetHistoryTransfer } from 'pulpe-shared';
import { AssetApi } from '@core/asset/asset-api';
import {
  confirm,
  ConfirmationDialog,
  type ConfirmationDialogData,
} from '@ui/dialogs/confirmation-dialog';
import { dialogFrame } from '@ui/dialogs/dialog-frame';
import { injectBudgetImpactMessage } from '../components/budget-impact-message';
import {
  AssetFormDialog,
  type AssetFormDialogData,
} from '../components/asset-form-dialog';
import {
  DefaultAccountDialog,
  type DefaultAccountDialogData,
} from '../components/default-account-dialog';
import {
  NetWorthIntroDialog,
  type NetWorthIntroDialogData,
  type NetWorthIntroResult,
} from '../components/net-worth-intro-dialog';
import {
  TransferFormDialog,
  type TransferFormDialogData,
} from '../components/transfer-form-dialog';

export type DeletionChoice = 'delete' | 'archive';

@Service({ autoProvided: false })
export class NetWorthDialogService {
  readonly #dialog = inject(MatDialog);
  readonly #transloco = inject(TranslocoService);
  readonly #breakpoints = inject(BreakpointObserver);
  readonly #assetApi = inject(AssetApi);
  readonly #budgetImpactMessage = injectBudgetImpactMessage();
  /** The route's injector: a form writes through its `NetWorthStore`. */
  readonly #injector = inject(Injector);

  async openCreate(): Promise<void> {
    await this.#openForm();
  }

  async openEdit(asset: Asset): Promise<void> {
    await this.#openForm(asset);
  }

  async openTransfer(
    data: { fromId: string } | { transfer: AssetHistoryTransfer },
  ): Promise<void> {
    const dialogRef = this.#dialog.open(TransferFormDialog, {
      data: {
        ...data,
        isFullScreen: this.#breakpoints.isMatched(Breakpoints.Handset),
      } satisfies TransferFormDialogData,
      injector: this.#injector,
      ...this.#size(),
    });
    await firstValueFrom(dialogRef.afterClosed());
  }

  /** Resolves with `'add'` when the explainer ends on « Ajouter mon premier compte ». */
  async openIntro(data: NetWorthIntroDialogData): Promise<NetWorthIntroResult> {
    const dialogRef = this.#dialog.open(NetWorthIntroDialog, {
      data,
      ariaLabelledBy: 'net-worth-intro-title',
      ...this.#size(),
    });
    return firstValueFrom(dialogRef.afterClosed());
  }

  /** Resolves with `true` when the user confirms. */
  async confirmDefaultAccount(
    asset: Asset,
    mode: DefaultAccountDialogData['mode'],
  ): Promise<boolean> {
    const dialogRef = this.#dialog.open(DefaultAccountDialog, {
      data: {
        accountName: asset.name,
        mode,
      } satisfies DefaultAccountDialogData,
      ...this.#size(),
    });
    return (await firstValueFrom(dialogRef.afterClosed())) === true;
  }

  #openForm(asset?: Asset): Promise<unknown> {
    const dialogRef = this.#dialog.open(AssetFormDialog, {
      data: {
        asset,
        isFullScreen: this.#breakpoints.isMatched(Breakpoints.Handset),
      } satisfies AssetFormDialogData,
      injector: this.#injector,
      ...this.#size(),
    });
    return firstValueFrom(dialogRef.afterClosed());
  }

  #size() {
    return dialogFrame(this.#breakpoints.isMatched(Breakpoints.Handset), {
      width: '560px',
      maxWidth: 'calc(100vw - 48px)',
    });
  }

  /**
   * Resolves with the choice, `null` when left. Deleting a separated account
   * puts its movements back in the budget: announce them first, and offer to
   * archive instead (which keeps them separated).
   */
  async confirmDelete(asset: Asset): Promise<DeletionChoice | null> {
    const deletion = {
      title: this.#transloco.translate('netWorth.deleteTitle', {
        name: asset.name,
      }),
      message: this.#transloco.translate('netWorth.deleteMessage'),
      confirmText: this.#transloco.translate('common.delete'),
      confirmColor: 'warn',
    } satisfies ConfirmationDialogData;
    if (asset.separatedFromBudget) {
      const { data: impact } = await firstValueFrom(
        this.#assetApi.budgetImpact$(asset.id, false),
      );
      if (impact.movementCount > 0) {
        const announcement = this.#budgetImpactMessage(impact, {
          leaving: false,
        });
        const dialogRef = this.#dialog.open(ConfirmationDialog, {
          data: {
            ...deletion,
            message: `${announcement}\n\n${deletion.message}`,
            // An archived account cannot be archived again.
            alternativeText: asset.archivedAt
              ? undefined
              : this.#transloco.translate('netWorth.archiveInstead'),
          } satisfies ConfirmationDialogData,
          width: '440px',
          maxWidth: '90vw',
        });
        const choice = await firstValueFrom(dialogRef.afterClosed());
        if (choice === 'alternative') return 'archive';
        return choice ? 'delete' : null;
      }
    }
    return (await confirm(this.#dialog, deletion, { maxWidth: '90vw' }))
      ? 'delete'
      : null;
  }
}
