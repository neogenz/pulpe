import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { DeleteAccountDialog } from './delete-account-dialog';
import { Logger } from '@core/logging/logger';
import { AuthSessionService, AuthStore } from '@core/auth';
import { DERIVE_CLIENT_KEY, EncryptionApi } from '@core/encryption';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';

const deriveClientKeyMock = vi.fn();

describe('DeleteAccountDialog', () => {
  let component: DeleteAccountDialog;
  let mockDialogRef: { close: Mock };
  let mockAuthSession: { verifyPassword: Mock };
  let mockAuthStore: { isOAuthOnly: ReturnType<typeof signal<boolean>> };
  let mockEncryptionApi: { getSalt$: Mock; validateKey$: Mock };
  let mockLogger: { debug: Mock; info: Mock; warn: Mock; error: Mock };

  function setup(isOAuth: boolean) {
    deriveClientKeyMock.mockReset();
    mockDialogRef = { close: vi.fn() };
    mockAuthSession = { verifyPassword: vi.fn() };
    mockAuthStore = { isOAuthOnly: signal(isOAuth) };
    mockEncryptionApi = {
      getSalt$: vi.fn(),
      validateKey$: vi.fn(),
    };
    mockLogger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        ...provideTranslocoForTest(),
        DeleteAccountDialog,
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: AuthSessionService, useValue: mockAuthSession },
        { provide: AuthStore, useValue: mockAuthStore },
        { provide: EncryptionApi, useValue: mockEncryptionApi },
        { provide: DERIVE_CLIENT_KEY, useValue: deriveClientKeyMock },
        { provide: Logger, useValue: mockLogger },
      ],
    });

    component = TestBed.inject(DeleteAccountDialog);
  }

  describe('OAuth user', () => {
    beforeEach(() => {
      setup(true);
    });

    it('should expose isOAuthOnly as true', () => {
      expect(component['isOAuthOnly']()).toBe(true);
    });

    it('should have vault code form control', () => {
      expect(component['vaultCodeForm'].vaultCode).toBeTruthy();
    });

    it('should have invalid vault code form when empty', () => {
      expect(component['vaultCodeForm']().valid()).toBe(false);
    });

    it('should have valid vault code form with numeric PIN', () => {
      component['vaultCodeForm']().value.set({ vaultCode: '1234' });
      expect(component['vaultCodeForm']().valid()).toBe(true);
    });

    it('should reject non-numeric vault code', () => {
      component['vaultCodeForm']().value.set({ vaultCode: 'abcd' });
      expect(
        component['vaultCodeForm'].vaultCode().getError('pattern'),
      ).toBeDefined();
    });

    it('should close dialog with true on correct vault code', async () => {
      mockEncryptionApi.getSalt$.mockReturnValue(
        of({ salt: 'test-salt', kdfIterations: 100000 }),
      );
      deriveClientKeyMock.mockResolvedValue('test-client-key-hex');
      mockEncryptionApi.validateKey$.mockReturnValue(of(undefined));

      component['vaultCodeForm']().value.set({ vaultCode: '1234' });

      await component['confirm']();

      expect(mockDialogRef.close).toHaveBeenCalledWith(true);
    });

    it('should show error message on incorrect vault code', async () => {
      mockEncryptionApi.getSalt$.mockReturnValue(
        of({ salt: 'test-salt', kdfIterations: 100000 }),
      );
      deriveClientKeyMock.mockResolvedValue('test-client-key-hex');
      mockEncryptionApi.validateKey$.mockReturnValue(
        throwError(() => new Error('Invalid key')),
      );

      component['vaultCodeForm']().value.set({ vaultCode: '9999' });

      await component['confirm']();

      expect(component['errorMessage']()).toBe('Code PIN incorrect');
      expect(mockDialogRef.close).not.toHaveBeenCalled();
    });

    it('should not call verifyPassword for OAuth user', async () => {
      mockEncryptionApi.getSalt$.mockReturnValue(
        of({ salt: 'test-salt', kdfIterations: 100000 }),
      );
      deriveClientKeyMock.mockResolvedValue('test-client-key-hex');
      mockEncryptionApi.validateKey$.mockReturnValue(of(undefined));

      component['vaultCodeForm']().value.set({ vaultCode: '1234' });

      await component['confirm']();

      expect(mockAuthSession.verifyPassword).not.toHaveBeenCalled();
    });

    it('should verify once when confirmed twice', async () => {
      mockEncryptionApi.getSalt$.mockReturnValue(
        throwError(() => new Error('Network error')),
      );
      component['vaultCodeForm']().value.set({ vaultCode: '1234' });

      await Promise.all([component['confirm'](), component['confirm']()]);

      expect(mockEncryptionApi.getSalt$).toHaveBeenCalledOnce();
    });
  });

  describe('Email user', () => {
    beforeEach(() => {
      setup(false);
    });

    it('should expose isOAuthOnly as false', () => {
      expect(component['isOAuthOnly']()).toBe(false);
    });

    it('should have password form control', () => {
      expect(component['deleteForm'].password).toBeTruthy();
    });

    it('should have invalid password form when empty', () => {
      expect(component['deleteForm']().valid()).toBe(false);
    });

    it.each(['', 'short'])(
      'does not verify an invalid password: %j',
      async (password) => {
        component['deleteForm'].password().value.set(password);

        await component['confirm']();

        expect(mockAuthSession.verifyPassword).not.toHaveBeenCalled();
        expect(component['deleteForm']().invalid()).toBe(true);
      },
    );

    it('should close dialog with true on correct password', async () => {
      mockAuthSession.verifyPassword.mockResolvedValue({ success: true });

      component['deleteForm']().value.set({ password: 'correctPass123' });

      await component['confirm']();

      expect(mockDialogRef.close).toHaveBeenCalledWith(true);
    });

    it('should set incorrect error on wrong password', async () => {
      mockAuthSession.verifyPassword.mockResolvedValue({
        success: false,
        error: 'Mot de passe incorrect',
      });

      component['deleteForm']().value.set({ password: 'wrongPass123' });

      await component['confirm']();

      expect(
        component['deleteForm'].password().getError('incorrect')?.message,
      ).toBe('Mot de passe incorrect');
      expect(mockDialogRef.close).not.toHaveBeenCalled();
    });

    it('should not call validateKey$ for email user', async () => {
      mockAuthSession.verifyPassword.mockResolvedValue({ success: true });

      component['deleteForm']().value.set({ password: 'correctPass123' });

      await component['confirm']();

      expect(mockEncryptionApi.validateKey$).not.toHaveBeenCalled();
    });

    it('should verify once when confirmed twice', async () => {
      mockAuthSession.verifyPassword.mockResolvedValue({ success: true });
      component['deleteForm']().value.set({ password: 'correctPass123' });

      await Promise.all([component['confirm'](), component['confirm']()]);

      expect(mockAuthSession.verifyPassword).toHaveBeenCalledOnce();
    });

    it('should show generic error on unexpected failure', async () => {
      mockAuthSession.verifyPassword.mockRejectedValue(
        new Error('Network error'),
      );

      component['deleteForm']().value.set({ password: 'correctPass123' });

      await component['confirm']();

      expect(component['errorMessage']()).toBe(
        'La vérification a échoué — réessaie plus tard',
      );
      expect(mockDialogRef.close).not.toHaveBeenCalled();
    });
  });
});
