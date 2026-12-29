import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { inject, Service } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { FEATURE_FLAGS, type SupportedCurrency } from 'pulpe-shared';

import { PostHogService } from '@core/analytics/posthog';
import { AssetApi } from '@core/asset/asset-api';
import { readNetWorth } from '@core/asset/net-worth';
import { MoneyCache } from '@core/cache/money-cache';
import { STORAGE_KEYS, StorageService } from '@core/storage';
import { dialogFrame } from '@ui/dialogs/dialog-frame';
import {
  ReconcileAccountsDialog,
  type ReconcileAccountsDialogData,
  type ReconcileNetWorth,
  toReconcileNetWorth,
} from './reconcile-accounts-dialog';

@Service()
export class ReconcileAccountsDialogService {
  readonly #dialog = inject(MatDialog);
  readonly #breakpoints = inject(BreakpointObserver);
  readonly #assetApi = inject(AssetApi);
  readonly #cache = inject(MoneyCache);
  readonly #postHog = inject(PostHogService);
  readonly #storage = inject(StorageService);
  #isOpening = false;

  // My accounts are read before the dialog exists, because it builds its rows
  // once: rows arriving after opening would overwrite what the user already
  // typed. With the flag off no request is made and the dialog opens at once,
  // on one empty row.
  async open(
    data: Omit<ReconcileAccountsDialogData, 'netWorth' | 'showGuide'>,
  ): Promise<void> {
    if (this.#isOpening) return;
    this.#isOpening = true;
    try {
      const netWorth = this.#postHog.isFeatureEnabled(FEATURE_FLAGS.NET_WORTH)
        ? await this.#readNetWorth(data.currency())
        : null;
      // The page can have moved to another month while the accounts loaded: the
      // dialog would close at once, so it must not open nor use up the first visit.
      if (data.realized() === null) return;
      // Seen from the moment it shows, whatever the exit: closing, skipping or
      // finishing it must never bring it back by itself.
      const showGuide = !this.#storage.get(STORAGE_KEYS.RECONCILE_GUIDE_SEEN);
      if (showGuide) this.#storage.set(STORAGE_KEYS.RECONCILE_GUIDE_SEEN, true);
      this.#dialog.open<ReconcileAccountsDialog, ReconcileAccountsDialogData>(
        ReconcileAccountsDialog,
        {
          data: { ...data, netWorth, showGuide },
          autoFocus: '[inputmode="decimal"]',
          disableClose: true,
          ...dialogFrame(this.#breakpoints.isMatched(Breakpoints.Handset), {
            width: '560px',
            maxWidth: 'calc(100vw - 48px)',
            // Pinned to the top: centred, it jumped with each step's height.
            position: { top: '64px' },
            maxHeight: 'calc(100dvh - 128px)',
          }),
        },
      );
    } finally {
      this.#isOpening = false;
    }
  }

  // Read from the server, not the shared cache: the deduction of a separated
  // account is its value today. A failed read is already reported by the HTTP
  // interceptor; the user loses only « Mon patrimoine » and reconciles as before.
  async #readNetWorth(
    currency: SupportedCurrency,
  ): Promise<ReconcileNetWorth | null> {
    try {
      return toReconcileNetWorth(
        await readNetWorth(this.#assetApi, this.#cache),
        currency,
      );
    } catch {
      return null;
    }
  }
}
