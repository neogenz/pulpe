import { provideZonelessChangeDetection } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter, Router } from '@angular/router';
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { NEVER, of, throwError } from 'rxjs';

import {
  ClientKeyService,
  DERIVE_CLIENT_KEY,
  EncryptionApi,
} from '@core/encryption';
import { ApiError } from '@core/api/api-error';
import { Logger } from '@core/logging/logger';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';

import RecoverVaultCode, { SUPPORT_URL } from './recover-vault-code';

describe('RecoverVaultCode', () => {
  let fixture: ComponentFixture<RecoverVaultCode>;
  let component: RecoverVaultCode;
  let mockClientKeyService: { setDirectKey: ReturnType<typeof vi.fn> };
  let mockEncryptionApi: {
    getSalt$: ReturnType<typeof vi.fn>;
    recover$: ReturnType<typeof vi.fn>;
    regenerateRecoveryKey$: ReturnType<typeof vi.fn>;
  };
  let mockDialog: { open: ReturnType<typeof vi.fn> };
  let mockSnackBar: { open: ReturnType<typeof vi.fn> };
  let mockLogger: {
    error: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
  };
  let mockDialogRef: { afterClosed: ReturnType<typeof vi.fn> };
  let navigateSpy: ReturnType<typeof vi.fn>;
  let deriveClientKeySpy: Mock;

  beforeEach(async () => {
    deriveClientKeySpy = vi.fn().mockResolvedValue('abcd'.repeat(16));
    mockDialogRef = {
      afterClosed: vi.fn().mockReturnValue(of(true)),
    };

    mockClientKeyService = {
      setDirectKey: vi.fn(),
    };

    mockEncryptionApi = {
      getSalt$: vi
        .fn()
        .mockReturnValue(of({ salt: 'salt-value', kdfIterations: 100000 })),
      recover$: vi.fn().mockReturnValue(of({ success: true })),
      regenerateRecoveryKey$: vi
        .fn()
        .mockReturnValue(of({ recoveryKey: 'ABCD-EFGH-IJKL-MNOP' })),
    };

    mockDialog = {
      open: vi.fn().mockReturnValue(mockDialogRef),
    };

    mockSnackBar = {
      open: vi.fn(),
    };

    mockLogger = {
      error: vi.fn(),
      warn: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [RecoverVaultCode],
      providers: [
        provideZonelessChangeDetection(),
        provideAnimationsAsync(),
        provideRouter([]),
        ...provideTranslocoForTest(),
        { provide: DERIVE_CLIENT_KEY, useValue: deriveClientKeySpy },
        { provide: ClientKeyService, useValue: mockClientKeyService },
        { provide: EncryptionApi, useValue: mockEncryptionApi },
        { provide: MatDialog, useValue: mockDialog },
        { provide: MatSnackBar, useValue: mockSnackBar },
        { provide: Logger, useValue: mockLogger },
      ],
    })
      .overrideComponent(RecoverVaultCode, {
        set: {
          providers: [{ provide: MatSnackBar, useValue: mockSnackBar }],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(RecoverVaultCode);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();

    const router = TestBed.inject(Router);
    navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  function fillFormViaDom(
    recoveryKey: string,
    newCode: string,
    confirmCode: string,
  ): void {
    const recoveryInput = fixture.nativeElement.querySelector(
      '[data-testid="recovery-key-input"]',
    ) as HTMLInputElement;
    recoveryInput.value = recoveryKey;
    recoveryInput.dispatchEvent(new Event('input'));

    const newCodeInput = fixture.nativeElement.querySelector(
      '[data-testid="new-vault-code-input"]',
    ) as HTMLInputElement;
    newCodeInput.value = newCode;
    newCodeInput.dispatchEvent(new Event('input'));

    const confirmInput = fixture.nativeElement.querySelector(
      '[data-testid="confirm-vault-code-input"]',
    ) as HTMLInputElement;
    confirmInput.value = confirmCode;
    confirmInput.dispatchEvent(new Event('input'));

    fixture.detectChanges();
  }

  async function submitFormViaDom(): Promise<void> {
    fixture.nativeElement
      .querySelector('[data-testid="recover-vault-code-form"]')
      .dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  describe('Component Structure', () => {
    it('should create successfully', () => {
      expect(component).toBeTruthy();
    });

    it('should render recovery key, new vault code, and confirm code inputs', () => {
      const recoveryInput = fixture.nativeElement.querySelector(
        '[data-testid="recovery-key-input"]',
      );
      const newCodeInput = fixture.nativeElement.querySelector(
        '[data-testid="new-vault-code-input"]',
      );
      const confirmInput = fixture.nativeElement.querySelector(
        '[data-testid="confirm-vault-code-input"]',
      );
      expect(recoveryInput).toBeTruthy();
      expect(newCodeInput).toBeTruthy();
      expect(confirmInput).toBeTruthy();
    });

    it('should render a contact support link pointing to pulpe.app/support', () => {
      const supportLink = fixture.nativeElement.querySelector(
        '[data-testid="contact-support-link"]',
      ) as HTMLAnchorElement;

      expect(supportLink).toBeTruthy();
      expect(supportLink.href).toBe(SUPPORT_URL);
      expect(supportLink.textContent).toContain('Contacter le support');
    });

    it('should warn that remembering the device keeps the key on it', () => {
      const hint = fixture.nativeElement.querySelector(
        '[data-testid="remember-device-hint"]',
      );

      expect(hint?.textContent?.trim()).toBe(
        "Si tu coches cette case, tes montants s'ouvriront sans code sur cet appareil. À éviter sur un ordinateur partagé.",
      );
    });
  });

  describe('Form Validation', () => {
    it('should not allow submit when recovery key is empty', () => {
      fillFormViaDom('', '1234', '1234');
      expect(component['form']().valid()).toBe(false);
    });

    it('should not allow submit when new vault code is empty', () => {
      fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '', '');
      expect(component['form']().valid()).toBe(false);
    });

    it('should not allow submit when new vault code is too short', () => {
      fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '12', '12');
      expect(component['form']().valid()).toBe(false);
    });

    it('should not allow submit when new vault code is non-numeric', () => {
      fillFormViaDom('ABCD-EFGH-IJKL-MNOP', 'abcd', 'abcd');
      expect(component['form']().valid()).toBe(false);
    });

    it('should not allow submit when confirm code is empty', () => {
      fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '1234', '');
      expect(component['form']().valid()).toBe(false);
    });

    it('should not allow submit when codes do not match', () => {
      fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '1234', '4321');
      expect(component['form']().valid()).toBe(false);
    });

    it('should allow submit when form is valid with matching codes', () => {
      fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '1234', '1234');
      expect(component['form']().valid()).toBe(true);
    });
  });

  describe('onSubmit - Valid Form', () => {
    beforeEach(() => {
      fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '1234', '1234');
    });

    it('should call getSalt$ to get encryption salt', async () => {
      await submitFormViaDom();
      await vi.waitFor(() =>
        expect(mockEncryptionApi.getSalt$).toHaveBeenCalled(),
      );
    });

    it('should call deriveClientKey with new vault code and salt', async () => {
      await submitFormViaDom();
      await vi.waitFor(() =>
        expect(deriveClientKeySpy).toHaveBeenCalledWith(
          '1234',
          'salt-value',
          100000,
        ),
      );
    });

    it('should call recover$ with recovery key and derived client key', async () => {
      await submitFormViaDom();
      await vi.waitFor(() =>
        expect(mockEncryptionApi.recover$).toHaveBeenCalledWith(
          'ABCD-EFGH-IJKL-MNOP',
          'abcd'.repeat(16),
        ),
      );
    });

    it('should call setDirectKey with derived client key', async () => {
      await submitFormViaDom();
      await vi.waitFor(() =>
        expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
          'abcd'.repeat(16),
          false,
        ),
      );
    });

    it('should call regenerateRecoveryKey$ after successful recovery', async () => {
      await submitFormViaDom();
      await vi.waitFor(() =>
        expect(mockEncryptionApi.regenerateRecoveryKey$).toHaveBeenCalled(),
      );
    });

    it('should open recovery dialog after successful recovery', async () => {
      await submitFormViaDom();
      await vi.waitFor(() => expect(mockDialog.open).toHaveBeenCalled());
    });

    it('should navigate to dashboard after dialog closes', async () => {
      mockDialogRef.afterClosed.mockReturnValue(of(true));
      await submitFormViaDom();
      await vi.waitFor(() =>
        expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']),
      );
    });

    it('should lock the fields while the request runs', async () => {
      mockEncryptionApi.getSalt$.mockReturnValue(NEVER);
      await submitFormViaDom();
      await fixture.whenStable();

      expect(
        fixture.nativeElement.querySelectorAll('input:enabled'),
      ).toHaveLength(0);
    });

    it('should reset isSubmitting after onSubmit completes', async () => {
      await submitFormViaDom();
      await vi.waitFor(() =>
        expect(component['form']().submitting()).toBe(false),
      );
    });
  });

  describe('onSubmit - Error Handling', () => {
    beforeEach(() => {
      fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '1234', '1234');
    });

    it('should show specific error message on 400 response (invalid recovery key)', async () => {
      mockEncryptionApi.recover$.mockReturnValue(
        throwError(() => new ApiError('Bad Request', undefined, 400, null)),
      );
      await submitFormViaDom();
      await vi.waitFor(() =>
        expect(component['errorMessage']()).toContain(
          'Clé de récupération invalide',
        ),
      );
    });

    it('should show generic error message on non-400 error', async () => {
      mockEncryptionApi.recover$.mockReturnValue(
        throwError(() => new ApiError('Server Error', undefined, 500, null)),
      );
      await submitFormViaDom();
      await vi.waitFor(() =>
        expect(component['errorMessage']()).toContain(
          "Quelque chose n'a pas fonctionné",
        ),
      );
    });

    it('should not call setDirectKey on recover$ failure', async () => {
      mockEncryptionApi.recover$.mockReturnValue(
        throwError(() => new ApiError('Bad Request', undefined, 400, null)),
      );
      await submitFormViaDom();
      await vi.waitFor(() => expect(component['errorMessage']()).not.toBe(''));
      expect(mockClientKeyService.setDirectKey).not.toHaveBeenCalled();
    });

    it('should not navigate on error', async () => {
      mockEncryptionApi.recover$.mockReturnValue(
        throwError(() => new ApiError('Bad Request', undefined, 400, null)),
      );
      await submitFormViaDom();
      await vi.waitFor(() => expect(component['errorMessage']()).not.toBe(''));
      expect(navigateSpy).not.toHaveBeenCalled();
    });
  });

  describe('onSubmit - ApiError handling', () => {
    beforeEach(() => {
      fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '1234', '1234');
    });

    it('should show specific error when recover$ throws ApiError with status 400', async () => {
      mockEncryptionApi.recover$.mockReturnValue(
        throwError(() => new ApiError('Bad request', 'ERR_INVALID', 400, null)),
      );
      await submitFormViaDom();
      await vi.waitFor(() =>
        expect(component['errorMessage']()).toContain(
          'Clé de récupération invalide',
        ),
      );
    });

    it('should show generic error when recover$ throws ApiError with status 500', async () => {
      mockEncryptionApi.recover$.mockReturnValue(
        throwError(() => new ApiError('Server error', undefined, 500, null)),
      );
      await submitFormViaDom();
      await vi.waitFor(() =>
        expect(component['errorMessage']()).toContain(
          "Quelque chose n'a pas fonctionné",
        ),
      );
    });

    it('should forward recovery when recover$ throws ENCRYPTION_REKEY_PARTIAL_FAILURE', async () => {
      mockEncryptionApi.recover$.mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'Partial failure',
              'ERR_ENCRYPTION_REKEY_PARTIAL_FAILURE',
              500,
              null,
            ),
        ),
      );

      await submitFormViaDom();

      await vi.waitFor(() => {
        expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
          'abcd'.repeat(16),
          false,
        );
        expect(mockEncryptionApi.regenerateRecoveryKey$).toHaveBeenCalled();
        expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']);
        expect(component['errorMessage']()).toBe('');
      });
    });

    it('should forward recovery and show snackbar when PARTIAL_FAILURE then regenerate fails', async () => {
      mockEncryptionApi.recover$.mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'Partial failure',
              'ERR_ENCRYPTION_REKEY_PARTIAL_FAILURE',
              500,
              null,
            ),
        ),
      );
      mockEncryptionApi.regenerateRecoveryKey$.mockReturnValue(
        throwError(() => new Error('Recovery key setup failed')),
      );

      await submitFormViaDom();

      await vi.waitFor(() => {
        expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
          'abcd'.repeat(16),
          false,
        );
        expect(mockSnackBar.open).toHaveBeenCalledWith(
          expect.stringContaining('clé de récupération'),
          'OK',
          expect.objectContaining({ duration: 8000 }),
        );
        expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']);
        expect(component['errorMessage']()).toBe('');
      });
    });
  });

  describe('onSubmit - Incomplete recovery', () => {
    beforeEach(() => {
      fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '1234', '1234');
    });

    it('should show error when setDirectKey throws after successful recover$', async () => {
      mockClientKeyService.setDirectKey.mockImplementation(() => {
        throw new Error('Invalid client key hex');
      });

      await submitFormViaDom();

      await vi.waitFor(() => {
        expect(mockEncryptionApi.recover$).toHaveBeenCalled();
        expect(mockEncryptionApi.regenerateRecoveryKey$).not.toHaveBeenCalled();
        expect(component['errorMessage']()).toContain(
          "Quelque chose n'a pas fonctionné",
        );
      });
    });

    it('should handle regenerateRecoveryKey$ failure gracefully after successful recovery', async () => {
      mockEncryptionApi.regenerateRecoveryKey$.mockReturnValue(
        throwError(() => new Error('Recovery key setup failed')),
      );

      await submitFormViaDom();

      await vi.waitFor(() => {
        expect(mockClientKeyService.setDirectKey).toHaveBeenCalled();
        expect(mockLogger.warn).toHaveBeenCalled();
        expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']);
      });
    });

    it('should show snackbar warning when regenerateRecoveryKey$ fails', async () => {
      mockEncryptionApi.regenerateRecoveryKey$.mockReturnValue(
        throwError(() => new Error('Recovery key setup failed')),
      );

      await submitFormViaDom();

      await vi.waitFor(() => {
        expect(mockSnackBar.open).toHaveBeenCalledWith(
          expect.stringContaining('clé de récupération'),
          'OK',
          expect.objectContaining({ duration: 8000 }),
        );
      });
    });
  });

  describe('Recovery key auto-formatting', () => {
    it('should auto-format recovery key with dashes on input', () => {
      const recoveryInput = fixture.nativeElement.querySelector(
        '[data-testid="recovery-key-input"]',
      ) as HTMLInputElement;
      recoveryInput.value = 'ABCDEFGHIJKLMNOPQRST';
      recoveryInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      const formValue = component['form'].recoveryKey().value();
      expect(formValue).toContain('-');
    });

    it('should take a refused character off the input', () => {
      const recoveryInput = fixture.nativeElement.querySelector(
        '[data-testid="recovery-key-input"]',
      ) as HTMLInputElement;
      for (const typed of ['ABCD', 'ABCD1']) {
        recoveryInput.value = typed;
        recoveryInput.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      }

      expect(recoveryInput.value).toBe('ABCD');
      expect(component['form'].recoveryKey().value()).toBe('ABCD');
    });

    it('should preserve formatted value if already formatted', () => {
      const recoveryInput = fixture.nativeElement.querySelector(
        '[data-testid="recovery-key-input"]',
      ) as HTMLInputElement;
      recoveryInput.value = 'ABCD-EFGH-IJKL-MNOP';
      recoveryInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      const formValue = component['form'].recoveryKey().value();
      expect(formValue).toBe('ABCD-EFGH-IJKL-MNOP');
    });
  });

  describe('Recovery key case insensitivity', () => {
    it('should accept lowercase recovery key and convert to uppercase', () => {
      const recoveryInput = fixture.nativeElement.querySelector(
        '[data-testid="recovery-key-input"]',
      ) as HTMLInputElement;
      recoveryInput.value = 'abcd-efgh-ijkl-mnop';
      recoveryInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      const formValue = component['form'].recoveryKey().value();
      expect(formValue).toBe('ABCD-EFGH-IJKL-MNOP');
    });

    it('should accept mixed case recovery key', () => {
      const recoveryInput = fixture.nativeElement.querySelector(
        '[data-testid="recovery-key-input"]',
      ) as HTMLInputElement;
      recoveryInput.value = 'AbCd-EfGh-IjKl-MnOp';
      recoveryInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      const formValue = component['form'].recoveryKey().value();
      expect(formValue).toMatch(/^[A-Z-]+$/);
    });
  });

  describe('Back button navigation', () => {
    it('should have back button with "Retour" text', () => {
      const buttons = fixture.nativeElement.querySelectorAll('button');
      const backButton = Array.from(buttons as NodeListOf<Element>).find(
        (btn) => btn.textContent?.includes('Retour'),
      );
      expect(backButton).toBeTruthy();
    });
  });
});
