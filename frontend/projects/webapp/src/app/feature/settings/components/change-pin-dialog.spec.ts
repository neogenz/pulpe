import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { submit } from '@angular/forms/signals';
import { MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';

import { ApiError } from '@core/api/api-error';
import { EncryptionApi, ClientKeyService } from '@core/encryption';
import { StorageService } from '@core/storage/storage.service';
import { DERIVE_CLIENT_KEY } from '@core/encryption/crypto.utils';
import { ChangePinDialog } from './change-pin-dialog';

const MOCK_OLD_CLIENT_KEY = 'a'.repeat(64);
const MOCK_NEW_CLIENT_KEY = 'b'.repeat(64);

describe('ChangePinDialog', () => {
  let component: ChangePinDialog;
  let mockedDeriveClientKey: Mock;
  let mockDialogRef: { close: Mock; disableClose: boolean };
  let mockEncryptionApi: {
    getSalt$: Mock;
    changePin$: Mock;
    validateKey$: Mock;
  };
  let mockClientKeyService: { setDirectKey: Mock };
  let mockStorage: { get: Mock };

  beforeEach(() => {
    mockDialogRef = { close: vi.fn(), disableClose: false };
    mockEncryptionApi = {
      getSalt$: vi
        .fn()
        .mockReturnValue(of({ salt: 'abcd1234', kdfIterations: 100000 })),
      changePin$: vi
        .fn()
        .mockReturnValue(
          of({ keyCheck: 'check', recoveryKey: 'recovery-key-123' }),
        ),
      validateKey$: vi.fn().mockReturnValue(of(undefined)),
    };
    mockClientKeyService = { setDirectKey: vi.fn() };
    mockStorage = { get: vi.fn().mockReturnValue(null) };

    mockedDeriveClientKey = vi
      .fn()
      .mockImplementation((pin: string) =>
        Promise.resolve(
          pin === '1234' ? MOCK_OLD_CLIENT_KEY : MOCK_NEW_CLIENT_KEY,
        ),
      );

    TestBed.configureTestingModule({
      providers: [
        ChangePinDialog,
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: EncryptionApi, useValue: mockEncryptionApi },
        { provide: ClientKeyService, useValue: mockClientKeyService },
        { provide: StorageService, useValue: mockStorage },
        { provide: DERIVE_CLIENT_KEY, useValue: mockedDeriveClientKey },
      ],
    });

    component = TestBed.inject(ChangePinDialog);
  });

  describe('Step 1 - Old PIN', () => {
    it('form invalid when empty', () => {
      expect(component['oldPinForm']().valid()).toBe(false);
    });

    it('form invalid when less than 4 digits', () => {
      component['oldPinForm']().value.set({ oldPin: '123' });
      expect(component['oldPinForm']().valid()).toBe(false);
    });

    it('form valid when exactly 4 digits', () => {
      component['oldPinForm']().value.set({ oldPin: '1234' });
      expect(component['oldPinForm']().valid()).toBe(true);
    });

    it('form invalid when non-numeric', () => {
      component['oldPinForm']().value.set({ oldPin: 'abcdef' });
      expect(component['oldPinForm']().valid()).toBe(false);
    });

    it('form invalid when more than 4 digits', () => {
      component['oldPinForm']().value.set({ oldPin: '123456' });
      expect(component['oldPinForm']().valid()).toBe(false);
    });

    it('transitions to step 2 after salt fetch and key validation', async () => {
      component['oldPinForm']().value.set({ oldPin: '1234' });

      await submit(component['oldPinForm']);

      expect(mockEncryptionApi.validateKey$).toHaveBeenCalled();
      expect(component['step']()).toBe(2);
    });

    it('shows error when salt fetch fails', async () => {
      mockEncryptionApi.getSalt$.mockReturnValue(
        throwError(() => new Error('Network error')),
      );
      component['oldPinForm']().value.set({ oldPin: '1234' });

      await submit(component['oldPinForm']);

      expect(component['errorMessage']()).toBe(
        'Une erreur est survenue — réessaie plus tard',
      );
      expect(component['step']()).toBe(1);
    });

    it('shows error when old PIN is incorrect', async () => {
      mockEncryptionApi.validateKey$.mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'Key check failed',
              'ERR_ENCRYPTION_KEY_CHECK_FAILED',
              400,
              undefined,
            ),
        ),
      );
      component['oldPinForm']().value.set({ oldPin: '1234' });

      await submit(component['oldPinForm']);

      expect(component['errorMessage']()).toBe('Code PIN incorrect');
      expect(component['step']()).toBe(1);
    });

    it('displays the refusal', async () => {
      const fixture = TestBed.createComponent(ChangePinDialog);
      fixture.componentInstance['errorMessage'].set('Code PIN incorrect');
      await fixture.whenStable();

      expect(
        fixture.nativeElement.querySelector('[data-testid="change-pin-error"]')
          .textContent,
      ).toContain('Code PIN incorrect');
    });

    it('shows rate limit error on 429', async () => {
      mockEncryptionApi.validateKey$.mockReturnValue(
        throwError(
          () => new ApiError('Too many requests', undefined, 429, undefined),
        ),
      );
      component['oldPinForm']().value.set({ oldPin: '1234' });

      await submit(component['oldPinForm']);

      expect(component['errorMessage']()).toBe(
        'Trop de tentatives — réessaie plus tard',
      );
      expect(component['step']()).toBe(1);
    });
  });

  describe('Step 2 - New PIN', () => {
    it('requires a matching confirmation before changing the encryption key', async () => {
      component['oldPinForm']().value.set({ oldPin: '1234' });
      await submit(component['oldPinForm']);
      component['newPinForm'].newPin().value.set('4321');
      expect(component['newPinForm']().valid()).toBe(false);

      component['newPinForm'].confirmPin().value.set('4322');
      expect(
        component['newPinForm'].confirmPin().getError('pinsMismatch'),
      ).toBeDefined();
      await submit(component['newPinForm']);
      expect(mockEncryptionApi.changePin$).not.toHaveBeenCalled();

      component['newPinForm'].confirmPin().value.set('4321');
      expect(component['newPinForm']().valid()).toBe(true);
    });

    it('form valid when exactly 4 digits', () => {
      component['newPinForm']().value.set({
        newPin: '4321',
        confirmPin: '4321',
      });
      expect(component['newPinForm']().valid()).toBe(true);
    });

    it('form invalid when more than 4 digits', () => {
      component['newPinForm']().value.set({
        newPin: '654321',
        confirmPin: '654321',
      });
      expect(component['newPinForm']().valid()).toBe(false);
    });
  });

  describe('Successful PIN change', () => {
    beforeEach(async () => {
      component['oldPinForm']().value.set({ oldPin: '1234' });
      await submit(component['oldPinForm']);
      component['newPinForm']().value.set({
        newPin: '4321',
        confirmPin: '4321',
      });
    });

    it('calls changePin$ with derived keys', async () => {
      await submit(component['newPinForm']);

      expect(mockEncryptionApi.changePin$).toHaveBeenCalledWith(
        MOCK_OLD_CLIENT_KEY,
        MOCK_NEW_CLIENT_KEY,
      );
    });

    it('calls setDirectKey with new client key', async () => {
      await submit(component['newPinForm']);

      expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
        MOCK_NEW_CLIENT_KEY,
        false,
      );
    });

    it('calls setDirectKey with useLocalStorage true when local key exists', async () => {
      mockStorage.get.mockReturnValue('some-key');

      await submit(component['newPinForm']);

      expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
        MOCK_NEW_CLIENT_KEY,
        true,
      );
    });

    it('closes dialog with recoveryKey result', async () => {
      await submit(component['newPinForm']);

      expect(mockDialogRef.close).toHaveBeenCalledWith({
        recoveryKey: 'recovery-key-123',
      });
    });
  });

  describe('Error handling', () => {
    beforeEach(async () => {
      component['oldPinForm']().value.set({ oldPin: '1234' });
      await submit(component['oldPinForm']);
      component['newPinForm']().value.set({
        newPin: '4321',
        confirmPin: '4321',
      });
    });

    it('shows error and goes back to step 1 on wrong PIN', async () => {
      mockEncryptionApi.changePin$.mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'Key check failed',
              'ERR_ENCRYPTION_KEY_CHECK_FAILED',
              400,
              undefined,
            ),
        ),
      );

      await submit(component['newPinForm']);

      expect(component['errorMessage']()).toBe('Code PIN actuel incorrect');
      expect(component['step']()).toBe(1);
    });

    it('shows error for same PIN', async () => {
      mockEncryptionApi.changePin$.mockReturnValue(
        throwError(
          () =>
            new ApiError('Same key', 'ERR_ENCRYPTION_SAME_KEY', 400, undefined),
        ),
      );

      await submit(component['newPinForm']);

      expect(component['errorMessage']()).toBe(
        "Le nouveau code PIN doit être différent de l'ancien",
      );
    });

    it('shows error for rate limiting', async () => {
      mockEncryptionApi.changePin$.mockReturnValue(
        throwError(
          () => new ApiError('Too many requests', undefined, 429, undefined),
        ),
      );

      await submit(component['newPinForm']);

      expect(component['errorMessage']()).toBe(
        'Trop de tentatives — réessaie plus tard',
      );
    });

    it('sets new client key and closes dialog on partial rekey failure', async () => {
      mockEncryptionApi.changePin$.mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'Partial rekey failure',
              'ERR_ENCRYPTION_REKEY_PARTIAL_FAILURE',
              500,
              undefined,
            ),
        ),
      );

      await submit(component['newPinForm']);

      expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
        MOCK_NEW_CLIENT_KEY,
        false,
      );
      expect(mockDialogRef.close).toHaveBeenCalledWith({ recoveryKey: null });
    });

    it('shows error and stays on step 2 on rekey failed (RPC rollback)', async () => {
      mockEncryptionApi.changePin$.mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'Rekey failed',
              'ERR_ENCRYPTION_REKEY_FAILED',
              500,
              undefined,
            ),
        ),
      );

      await submit(component['newPinForm']);

      expect(component['errorMessage']()).toBe(
        'Le changement de code a échoué : ton ancien code PIN reste actif, réessaie plus tard',
      );
      expect(component['step']()).toBe(2);
      expect(mockClientKeyService.setDirectKey).not.toHaveBeenCalled();
      expect(mockDialogRef.close).not.toHaveBeenCalled();
    });

    it('shows generic error for unknown failures and resets to step 1', async () => {
      mockEncryptionApi.changePin$.mockReturnValue(
        throwError(() => new Error('Unknown')),
      );

      await submit(component['newPinForm']);

      expect(component['errorMessage']()).toBe(
        'Le changement de code PIN a échoué — réessaie plus tard',
      );
      expect(component['step']()).toBe(1);
    });
  });

  describe('Loading state', () => {
    it('prevents dismissing while the PIN change is pending, then restores dismissal on failure', async () => {
      component['oldPinForm']().value.set({ oldPin: '1234' });
      await submit(component['oldPinForm']);
      let rejectDerivation!: (reason: Error) => void;
      mockedDeriveClientKey.mockReturnValueOnce(
        new Promise<string>((_, reject) => {
          rejectDerivation = reject;
        }),
      );
      component['newPinForm']().value.set({
        newPin: '4321',
        confirmPin: '4321',
      });

      const submission = submit(component['newPinForm']);
      expect(mockDialogRef.disableClose).toBe(true);
      rejectDerivation(new Error('Derivation failed'));
      await submission;

      expect(mockDialogRef.disableClose).toBe(false);
      expect(component['isSubmitting']()).toBe(false);
    });

    it('isSubmitting true during submission', async () => {
      let resolvePromise: () => void;
      const blockingPromise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });

      mockEncryptionApi.getSalt$.mockReturnValue(
        of({ salt: 'abcd1234', kdfIterations: 100000 }),
      );

      // Mock deriveClientKey to block

      mockedDeriveClientKey.mockImplementationOnce(() =>
        blockingPromise.then(() => MOCK_OLD_CLIENT_KEY),
      );

      component['oldPinForm']().value.set({ oldPin: '1234' });
      const submitPromise = submit(component['oldPinForm']);

      expect(component['isSubmitting']()).toBe(true);

      resolvePromise!();
      await submitPromise;

      expect(component['isSubmitting']()).toBe(false);
    });
  });
});
