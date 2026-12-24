import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { inject, LOCALE_ID, Service } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import type { Asset, AssetCategory, AssetHistoryTransfer } from 'pulpe-shared';
import { AssetApi } from '@core/asset/asset-api';
import { UserSettingsStore } from '@core/user-settings';
import {
  ConfirmationDialog,
  type ConfirmationDialogData,
} from '@ui/dialogs/confirmation-dialog';
import {
  AccountDeletionDialog,
  type AccountDeletionChoice,
  type AccountDeletionDialogData,
} from '../components/account-deletion-dialog';
import { budgetImpactMessage } from '../components/budget-impact-message';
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
import type {
  AssetCreateRequest,
  AssetEditRequest,
  TransferWrite,
} from './net-worth-store';
import { CURRENCY_METADATA } from 'pulpe-shared';

export type DeletionChoice = 'delete' | 'archive';

@Service({ autoProvided: false })
export class NetWorthDialogService {
  readonly #dialog = inject(MatDialog);
  readonly #transloco = inject(TranslocoService);
  readonly #breakpoints = inject(BreakpointObserver);
  readonly #assetApi = inject(AssetApi);
  readonly #settings = inject(UserSettingsStore);
  readonly #locale = inject(LOCALE_ID);

  /** The form stays open until `save` answers `true`. */
  async openCreate(
    categories: AssetCategory[],
    assets: Asset[],
    save: (request: AssetCreateRequest) => Promise<boolean>,
  ): Promise<void> {
    await this.#openForm({
      categories,
      assets,
      save: (request) => save(request as AssetCreateRequest),
    });
  }

  /** The form stays open until `save` answers `true`; an untouched sheet never calls it. */
  async openEdit(
    asset: Asset,
    categories: AssetCategory[],
    assets: Asset[],
    save: (request: AssetEditRequest) => Promise<boolean>,
  ): Promise<void> {
    await this.#openForm({
      categories,
      assets,
      asset,
      save: (request) => save(request as AssetEditRequest),
    });
  }

  /** The sheet stays open until `save` answers `true`; a left or untouched sheet never calls it. */
  async openTransfer(
    data: { fromId: string } | { transfer: AssetHistoryTransfer },
    save: (write: TransferWrite) => Promise<boolean>,
  ): Promise<void> {
    const dialogRef = this.#dialog.open(TransferFormDialog, {
      data: {
        ...data,
        save,
        isFullScreen: this.#breakpoints.isMatched(Breakpoints.Handset),
      } satisfies TransferFormDialogData,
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

  // Full screen on a phone: the fields would not fit a centred card above a keyboard.
  #openForm(data: Omit<AssetFormDialogData, 'isFullScreen'>): Promise<unknown> {
    const isFullScreen = this.#breakpoints.isMatched(Breakpoints.Handset);
    const dialogRef = this.#dialog.open(AssetFormDialog, {
      data: { ...data, isFullScreen } satisfies AssetFormDialogData,
      ...this.#size(),
    });
    return firstValueFrom(dialogRef.afterClosed());
  }

  #size() {
    return this.#breakpoints.isMatched(Breakpoints.Handset)
      ? {
          panelClass: 'full-screen-dialog',
          width: '100dvw',
          maxWidth: '100dvw',
          height: '100dvh',
          maxHeight: '100dvh',
        }
      : { width: '560px', maxWidth: 'calc(100vw - 48px)' };
  }

  /**
   * Resolves with the choice, `null` when left. Deleting a separated account
   * puts its movements back in the budget: announce them first, and offer to
   * archive instead (which keeps them separated).
   */
  async confirmDelete(asset: Asset): Promise<DeletionChoice | null> {
    const title = this.#transloco.translate('netWorth.deleteTitle', {
      name: asset.name,
    });
    const message = this.#transloco.translate('netWorth.deleteMessage');
    if (asset.separatedFromBudget) {
      const { data: impact } = await firstValueFrom(
        this.#assetApi.budgetImpact$(asset.id, false),
      );
      if (impact.movementCount > 0) {
        const announcement = budgetImpactMessage(impact, {
          leaving: false,
          translate: (key, params) => this.#transloco.translate(key, params),
          locale: this.#locale,
          numberLocale:
            CURRENCY_METADATA[this.#settings.currency()].numberLocale,
        });
        const dialogRef = this.#dialog.open(AccountDeletionDialog, {
          data: {
            title,
            message: `${announcement}\n\n${message}`,
            canArchive: asset.archivedAt === null,
          } satisfies AccountDeletionDialogData,
          width: '440px',
          maxWidth: '90vw',
        });
        const choice: AccountDeletionChoice = await firstValueFrom(
          dialogRef.afterClosed(),
        );
        return choice ?? null;
      }
    }
    const dialogRef = this.#dialog.open(ConfirmationDialog, {
      data: {
        title,
        message,
        confirmText: this.#transloco.translate('common.delete'),
        confirmColor: 'warn',
      } satisfies ConfirmationDialogData,
      width: '400px',
      maxWidth: '90vw',
    });
    return (await firstValueFrom(dialogRef.afterClosed())) === true
      ? 'delete'
      : null;
  }
}
