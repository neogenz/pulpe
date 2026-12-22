import {
  LOCALE_ID,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatDialog } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetApi } from '@core/asset/asset-api';
import { UserSettingsStore } from '@core/user-settings';
import { buildAsset } from '@app/testing/net-worth-fixtures';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { ConfirmationDialog } from '@ui/dialogs/confirmation-dialog';
import { AccountDeletionDialog } from '../components/account-deletion-dialog';
import { DefaultAccountDialog } from '../components/default-account-dialog';
import { TransferFormDialog } from '../components/transfer-form-dialog';
import { NetWorthDialogService } from './net-worth-dialog.service';

const impact = {
  movementCount: 3,
  firstMonth: { month: 10, year: 2026 },
  lastMonth: { month: 11, year: 2026 },
  currentMonth: { month: 11, year: 2026 },
  available: { before: 6000, after: 11000 },
};

describe('NetWorthDialogService.confirmDelete', () => {
  const open = vi.fn();
  const budgetImpact$ = vi.fn();
  let service: NetWorthDialogService;

  const closeWith = (result: unknown) =>
    open.mockReturnValue({ afterClosed: () => of(result) });

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: LOCALE_ID, useValue: 'fr-CH' },
        { provide: MatDialog, useValue: { open } },
        { provide: BreakpointObserver, useValue: { isMatched: () => false } },
        { provide: AssetApi, useValue: { budgetImpact$ } },
        { provide: UserSettingsStore, useValue: { currency: signal('CHF') } },
        NetWorthDialogService,
      ],
    });
    service = TestBed.inject(NetWorthDialogService);
    budgetImpact$.mockReturnValue(of({ success: true, data: impact }));
  });

  describe('openTransfer (PUL-393)', () => {
    it('opens the transfer dialog on the account with the write it must wait for', async () => {
      const save = vi.fn();
      closeWith(undefined);

      await service.openTransfer({ fromId: 'a' }, save);

      const [component, config] = open.mock.calls[0];
      expect(component).toBe(TransferFormDialog);
      expect(config.data).toEqual({ fromId: 'a', save, isFullScreen: false });
    });
  });

  describe('confirmDefaultAccount (PUL-398)', () => {
    it('CA29: opens the default-account dialog on the account name and resolves with the confirmation', async () => {
      closeWith(true);

      const result = await service.confirmDefaultAccount(
        buildAsset({ name: 'Compte courant' }),
        'unset',
      );

      expect(result).toBe(true);
      const [component, config] = open.mock.calls[0];
      expect(component).toBe(DefaultAccountDialog);
      expect(config.data).toEqual({
        accountName: 'Compte courant',
        mode: 'unset',
      });
    });

    it('CA29: leaving the dialog resolves with false', async () => {
      closeWith(undefined);

      expect(await service.confirmDefaultAccount(buildAsset({}), 'set')).toBe(
        false,
      );
    });
  });

  it('CA10: a separated account with movements announces their return and offers « Archiver plutôt »', async () => {
    closeWith('archive');
    const asset = buildAsset({
      name: 'Chantier Dupont',
      separatedFromBudget: true,
    });

    expect(await service.confirmDelete(asset)).toBe('archive');

    expect(budgetImpact$).toHaveBeenCalledWith(asset.id, false);
    const [component, config] = open.mock.calls[0];
    expect(component).toBe(AccountDeletionDialog);
    expect(config.data.title).toBe('Supprimer Chantier Dupont ?');
    expect(config.data.message).toBe(
      "3 mouvements d'octobre à novembre reviennent dans ton budget. Ton disponible de novembre passe de 6’000 à 11’000.\n\nTout son historique de valeurs est supprimé aussi. Archive-le plutôt pour le sortir des totaux en gardant l'historique.",
    );
    expect(config.data.canArchive).toBe(true);
  });

  it('CA10: an archived separated account cannot be archived again', async () => {
    closeWith('delete');
    const asset = buildAsset({
      separatedFromBudget: true,
      archivedAt: '2026-11-01T10:00:00.000Z',
    });

    expect(await service.confirmDelete(asset)).toBe('delete');
    expect(open.mock.calls[0][1].data.canArchive).toBe(false);
  });

  it('CA10: a separated account without movement gets the plain confirmation', async () => {
    budgetImpact$.mockReturnValue(
      of({
        success: true,
        data: { ...impact, movementCount: 0, available: null },
      }),
    );
    closeWith(true);

    expect(
      await service.confirmDelete(buildAsset({ separatedFromBudget: true })),
    ).toBe('delete');
    expect(open.mock.calls[0][0]).toBe(ConfirmationDialog);
  });

  it('an account of the budget is confirmed as today, without a dry run', async () => {
    closeWith(false);

    expect(await service.confirmDelete(buildAsset({}))).toBeNull();
    expect(budgetImpact$).not.toHaveBeenCalled();
    expect(open.mock.calls[0][0]).toBe(ConfirmationDialog);
  });

  it('leaving the three-choice dialog resolves with nothing', async () => {
    closeWith(undefined);
    expect(
      await service.confirmDelete(buildAsset({ separatedFromBudget: true })),
    ).toBeNull();
  });

  it('a failed dry run rejects, opening nothing', async () => {
    budgetImpact$.mockReturnValue(throwError(() => new Error('boom')));
    await expect(
      service.confirmDelete(buildAsset({ separatedFromBudget: true })),
    ).rejects.toThrow('boom');
    expect(open).not.toHaveBeenCalled();
  });
});
