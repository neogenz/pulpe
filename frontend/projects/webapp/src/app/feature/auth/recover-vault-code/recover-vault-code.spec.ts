import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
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
        provideRouter([]),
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

  it.each([
    ['', '1234', '1234', ['required']],
    ['ABCD-EFGH-IJKL-MNOP', '', '', ['required', 'required']],
    ['ABCD-EFGH-IJKL-MNOP', '12', '12', ['minLength']],
    ['ABCD-EFGH-IJKL-MNOP', 'abcd', 'abcd', ['pattern']],
    ['ABCD-EFGH-IJKL-MNOP', '1234', '', ['required']],
    ['ABCD-EFGH-IJKL-MNOP', '1234', '4321', ['pinsMismatch']],
    ['ABCD-EFGH-IJKL-MNOP', '1234', '1234', []],
  ])(
    'should check the key "%s" with the PIN "%s" confirmed by "%s"',
    (recoveryKey, newCode, confirmCode, errors) => {
      fillFormViaDom(recoveryKey, newCode, confirmCode);

      expect(
        component['form']()
          .errorSummary()
          .map((error) => error.kind),
      ).toEqual(errors);
    },
  );

  it('should recover with the new PIN, show the new recovery key and open the dashboard', async () => {
    fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '1234', '1234');

    await submitFormViaDom();

    await vi.waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']),
    );
    expect(deriveClientKeySpy).toHaveBeenCalledWith(
      '1234',
      'salt-value',
      100000,
    );
    expect(mockEncryptionApi.recover$).toHaveBeenCalledWith(
      'ABCD-EFGH-IJKL-MNOP',
      'abcd'.repeat(16),
    );
    expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
      'abcd'.repeat(16),
      false,
    );
    expect(mockEncryptionApi.regenerateRecoveryKey$).toHaveBeenCalledOnce();
    expect(mockDialog.open).toHaveBeenCalledOnce();
  });

  it('should lock the fields while the request runs', async () => {
    fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '1234', '1234');
    mockEncryptionApi.getSalt$.mockReturnValue(NEVER);

    await submitFormViaDom();
    await fixture.whenStable();

    expect(
      fixture.nativeElement.querySelectorAll('input:enabled'),
    ).toHaveLength(0);
  });

  it.each([
    ['a wrong recovery key', 400, 'Clé de récupération invalide'],
    ['a server error', 500, "Quelque chose n'a pas fonctionné"],
  ])(
    'should explain %s and keep the vault closed',
    async (_label, status, message) => {
      fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '1234', '1234');
      mockEncryptionApi.recover$.mockReturnValue(
        throwError(() => new ApiError('Refused', undefined, status, null)),
      );

      await submitFormViaDom();

      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(
          fixture.nativeElement.querySelector('[role="alert"]').textContent,
        ).toContain(message);
      });
      expect(mockClientKeyService.setDirectKey).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    },
  );

  describe('onSubmit - Half-done recovery', () => {
    beforeEach(() => {
      fillFormViaDom('ABCD-EFGH-IJKL-MNOP', '1234', '1234');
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

    it('should open the dashboard and say it when the new recovery key is missing', async () => {
      mockEncryptionApi.regenerateRecoveryKey$.mockReturnValue(
        throwError(() => new Error('Recovery key setup failed')),
      );

      await submitFormViaDom();

      await vi.waitFor(() => {
        expect(mockClientKeyService.setDirectKey).toHaveBeenCalled();
        expect(mockLogger.warn).toHaveBeenCalled();
        expect(mockSnackBar.open).toHaveBeenCalledWith(
          expect.stringContaining('clé de récupération'),
          'OK',
          expect.objectContaining({ duration: 8000 }),
        );
        expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']);
      });
    });
  });

  describe('Recovery key auto-formatting', () => {
    it('should auto-format recovery key with dashes on input', () => {
      const recoveryInput = fixture.nativeElement.querySelector(
        '[data-testid="recovery-key-input"]',
      ) as HTMLInputElement;
      recoveryInput.value = 'abcd2345efgh';
      recoveryInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(recoveryInput.value).toBe('ABCD-2345-EFGH');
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
  });

  describe('Back button navigation', () => {
    it('should go back to the PIN entry from "Retour"', () => {
      const router = TestBed.inject(Router);
      const navigateByUrl = vi
        .spyOn(router, 'navigateByUrl')
        .mockResolvedValue(true);
      const buttons: HTMLButtonElement[] = Array.from(
        fixture.nativeElement.querySelectorAll('button'),
      );
      buttons.find((button) => button.textContent?.includes('Retour'))?.click();

      expect(String(navigateByUrl.mock.calls[0]?.[0])).toBe(
        '/enter-vault-code',
      );
    });
  });
});
