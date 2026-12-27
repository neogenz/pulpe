import { signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { submit } from '@angular/forms/signals';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { of, throwError } from 'rxjs';

import { AuthSessionService, AuthStore } from '@core/auth';
import { ApiError } from '@core/api/api-error';
import { PostHogService } from '@core/analytics/posthog';
import {
  ClientKeyService,
  DERIVE_CLIENT_KEY,
  EncryptionApi,
} from '@core/encryption';
import { ANALYTICS_EVENTS, API_ERROR_CODES } from 'pulpe-shared';

import { LogoutFlow } from '@pattern/logout/logout-flow';
import SetupVaultCode from './setup-vault-code';

const apiError = (code: string, status = 400) =>
  new ApiError(code, code, status, undefined);

describe('SetupVaultCode', () => {
  let component: SetupVaultCode;
  let fixture: ComponentFixture<SetupVaultCode>;
  let mockUpdateUser: ReturnType<typeof vi.fn>;
  let logoutFlow: {
    run: ReturnType<typeof vi.fn>;
    isRunning: WritableSignal<boolean>;
  };
  let mockAuthSessionService: {
    getClient: ReturnType<typeof vi.fn>;
  };
  let mockClientKeyService: {
    setDirectKey: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  };
  let mockEncryptionApi: {
    getSalt$: ReturnType<typeof vi.fn>;
    validateKey$: ReturnType<typeof vi.fn>;
    setupRecoveryKey$: ReturnType<typeof vi.fn>;
    regenerateRecoveryKey$: ReturnType<typeof vi.fn>;
  };
  let mockDialog: { open: ReturnType<typeof vi.fn> };
  let mockPostHogService: { captureEvent: ReturnType<typeof vi.fn> };
  let mockDialogRef: { afterClosed: ReturnType<typeof vi.fn> };
  let navigateSpy: ReturnType<typeof vi.fn>;
  let deriveClientKeySpy: Mock;

  beforeEach(async () => {
    deriveClientKeySpy = vi.fn().mockResolvedValue('abcd'.repeat(16));
    mockDialogRef = {
      afterClosed: vi.fn().mockReturnValue(of(true)),
    };

    mockUpdateUser = vi.fn().mockResolvedValue({ data: {}, error: null });
    logoutFlow = { run: vi.fn(), isRunning: signal(false) };
    mockAuthSessionService = {
      getClient: vi.fn().mockReturnValue({
        auth: { updateUser: mockUpdateUser },
      }),
    };

    mockClientKeyService = {
      setDirectKey: vi.fn(),
      clear: vi.fn(),
    };

    mockEncryptionApi = {
      getSalt$: vi
        .fn()
        .mockReturnValue(of({ salt: 'salt-value', kdfIterations: 100000 })),
      validateKey$: vi.fn().mockReturnValue(of(undefined)),
      setupRecoveryKey$: vi
        .fn()
        .mockReturnValue(of({ recoveryKey: 'ABCD-EFGH-IJKL-MNOP' })),
      regenerateRecoveryKey$: vi
        .fn()
        .mockReturnValue(of({ recoveryKey: 'WXYZ-1234-5678-90AB' })),
    };

    mockDialog = {
      open: vi.fn().mockReturnValue(mockDialogRef),
    };

    mockPostHogService = {
      captureEvent: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [SetupVaultCode],
      providers: [
        provideRouter([]),
        { provide: DERIVE_CLIENT_KEY, useValue: deriveClientKeySpy },
        { provide: AuthSessionService, useValue: mockAuthSessionService },
        {
          provide: AuthStore,
          useValue: { user: () => ({ email: 'test@pulpe.ch' }) },
        },
        { provide: ClientKeyService, useValue: mockClientKeyService },
        { provide: EncryptionApi, useValue: mockEncryptionApi },
        { provide: MatDialog, useValue: mockDialog },
        { provide: PostHogService, useValue: mockPostHogService },
        { provide: LogoutFlow, useValue: logoutFlow },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SetupVaultCode);
    component = fixture.componentInstance;

    const router = TestBed.inject(Router);
    navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  function fillValidForm(): void {
    component['form']().value.set({
      vaultCode: '1234',
      confirmCode: '1234',
      rememberDevice: false,
    });
  }

  describe('what the page says', () => {
    it('should warn that remembering the device keeps the key on it', () => {
      fixture.detectChanges();

      const hint = fixture.nativeElement.querySelector(
        '[data-testid="remember-device-hint"]',
      );

      expect(hint?.textContent?.trim()).toBe(
        "Si tu coches cette case, tes montants s'ouvriront sans code sur cet appareil. À éviter sur un ordinateur partagé.",
      );
    });

    it('should show account as completed and security as the active stage', () => {
      fixture.detectChanges();

      const journey = fixture.nativeElement.querySelector(
        '[data-testid="onboarding-journey"]',
      ) as HTMLElement;

      expect(journey.textContent).toContain('Compte');
      expect(journey.textContent).toContain('Sécurité');
      expect(journey.textContent).toContain('Premier budget');
      expect(journey.getAttribute('aria-label')).toBe(
        'Création de ton espace : étape 2 sur 3',
      );
      expect(
        journey.querySelector('[aria-current="step"]')?.textContent,
      ).toContain('Sécurité');
      expect(
        journey.querySelector('[data-state="completed"]')?.textContent,
      ).toContain('Compte');
    });

    it('should show which account is configuring its PIN', () => {
      fixture.detectChanges();

      expect(
        fixture.nativeElement
          .querySelector('[data-testid="authenticated-email-label"]')
          ?.textContent.trim(),
      ).toBe('Connecté avec test@pulpe.ch');
    });
  });

  describe('Form Validation', () => {
    const errorsOf = (field: 'vaultCode' | 'confirmCode') => {
      const state = component['form'][field]();
      return state.errors().map((error) => error.kind);
    };

    it.each([
      ['', ['required']],
      ['12', ['minLength']],
      ['12345', ['maxLength']],
      ['abcd', ['pattern']],
      ['1234', []],
    ])('should check the PIN "%s"', (pin, errors) => {
      component['form'].vaultCode().value.set(pin);

      expect(errorsOf('vaultCode')).toEqual(errors);
    });

    it.each([
      ['1234', '', ['required']],
      ['1234', '4321', ['pinsMismatch']],
      ['', '4321', []],
      ['1234', '1234', []],
    ])(
      'should compare the PIN "%s" with its confirmation "%s"',
      (pin, confirmation, errors) => {
        component['form'].vaultCode().value.set(pin);
        component['form'].confirmCode().value.set(confirmation);

        expect(errorsOf('confirmCode')).toEqual(errors);
      },
    );

    it.each([
      ['', '', 'Ton code PIN est nécessaire'],
      ['12', '12', 'Le code PIN doit faire 4 chiffres'],
      ['1234', '4321', 'Les deux codes ne sont pas identiques — réessaie'],
    ])(
      'should say what is wrong with "%s" confirmed by "%s"',
      async (pin, confirmation, message) => {
        component['form']().value.set({
          vaultCode: pin,
          confirmCode: confirmation,
          rememberDevice: false,
        });
        component['form'].vaultCode().markAsTouched();
        component['form'].confirmCode().markAsTouched();
        await fixture.whenStable();

        expect(
          fixture.nativeElement.querySelector('mat-error')?.textContent.trim(),
        ).toBe(message);
      },
    );
  });

  describe('submit button', () => {
    const isDisabled = async () => {
      await fixture.whenStable();
      return fixture.nativeElement.querySelector(
        '[data-testid="setup-vault-code-submit-button"]',
      ).disabled;
    };

    it('should wait for a valid form', async () => {
      expect(await isDisabled()).toBe(true);

      fillValidForm();
      expect(await isDisabled()).toBe(false);
    });

    it('should close with the fields while the PIN is being set', async () => {
      fillValidForm();
      let finishDerivation!: (key: string) => void;
      deriveClientKeySpy.mockReturnValue(
        new Promise((resolve) => (finishDerivation = resolve)),
      );

      const setup = submit(component['form']);

      expect(await isDisabled()).toBe(true);
      expect(component['form'].vaultCode().disabled()).toBe(true);

      finishDerivation('abcd'.repeat(16));
      await setup;
    });
  });

  describe('onSubmit - Valid Form', () => {
    beforeEach(() => {
      fillValidForm();
    });

    it('should call getSalt$ to get encryption salt', async () => {
      await submit(component['form']);
      expect(mockEncryptionApi.getSalt$).toHaveBeenCalled();
    });

    it('should call deriveClientKey with vault code and salt', async () => {
      await submit(component['form']);
      expect(deriveClientKeySpy).toHaveBeenCalledWith(
        '1234',
        'salt-value',
        100000,
      );
    });

    it('should call setDirectKey with derived client key and rememberDevice flag', async () => {
      await submit(component['form']);
      expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
        'abcd'.repeat(16),
        false,
      );
    });

    it('should leave vault initialization to setupRecoveryKey$', async () => {
      await submit(component['form']);
      expect(mockEncryptionApi.validateKey$).not.toHaveBeenCalled();
      expect(mockEncryptionApi.setupRecoveryKey$).toHaveBeenCalledOnce();
      expect(
        mockClientKeyService.setDirectKey.mock.invocationCallOrder[0],
      ).toBeLessThan(
        mockEncryptionApi.setupRecoveryKey$.mock.invocationCallOrder[0] ?? 0,
      );
    });

    it('should call updateUser to set vaultCodeConfigured', async () => {
      await submit(component['form']);
      expect(mockUpdateUser).toHaveBeenCalledWith({
        data: { vaultCodeConfigured: true },
      });
    });

    it('should call setupRecoveryKey$ after successful setup', async () => {
      await submit(component['form']);
      expect(mockEncryptionApi.setupRecoveryKey$).toHaveBeenCalled();
    });

    it('should open recovery dialog after successful setup', async () => {
      await submit(component['form']);
      expect(mockDialog.open).toHaveBeenCalled();
    });

    it('should navigate to dashboard after dialog closes', async () => {
      mockDialogRef.afterClosed.mockReturnValue(of(true));
      await submit(component['form']);
      expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']);
    });

    it('should reset isSubmitting after onSubmit completes', async () => {
      await submit(component['form']);
      expect(component['form']().submitting()).toBe(false);
    });

    it('should use localStorage when rememberDevice is checked', async () => {
      component['form'].rememberDevice().value.set(true);
      await submit(component['form']);
      expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
        'abcd'.repeat(16),
        true,
      );
    });

    it('should capture pin_setup_completed on success', async () => {
      await submit(component['form']);
      expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
        ANALYTICS_EVENTS.PIN_SETUP_COMPLETED,
      );
    });
  });

  describe('onSubmit - Error Handling', () => {
    beforeEach(() => {
      fillValidForm();
    });

    it('should not submit when form is invalid', async () => {
      component['form'].vaultCode().value.set('');
      await submit(component['form']);
      expect(mockEncryptionApi.getSalt$).not.toHaveBeenCalled();
    });

    it('should set error message on submission failure', async () => {
      vi.spyOn(mockEncryptionApi, 'getSalt$').mockReturnValue(
        throwError(() => new Error('Network error')),
      );
      await submit(component['form']);
      expect(component['errorMessage']()).toContain(
        "Quelque chose n'a pas fonctionné",
      );
    });

    it('should reset isSubmitting on error', async () => {
      vi.spyOn(mockEncryptionApi, 'getSalt$').mockReturnValue(
        throwError(() => new Error('Network error')),
      );
      await submit(component['form']);
      expect(component['form']().submitting()).toBe(false);
    });

    it('should not call captureEvent when setup fails', async () => {
      vi.spyOn(mockEncryptionApi, 'getSalt$').mockReturnValue(
        throwError(() => new Error('Network error')),
      );
      await submit(component['form']);
      expect(mockPostHogService.captureEvent).not.toHaveBeenCalled();
    });
  });

  describe('onSubmit - Partial failure chains', () => {
    beforeEach(() => {
      fillValidForm();
    });

    it('should not mark vaultCodeConfigured when setupRecoveryKey$ fails', async () => {
      mockEncryptionApi.setupRecoveryKey$.mockReturnValue(
        throwError(() => new Error('Recovery setup failed')),
      );

      await submit(component['form']);

      expect(mockUpdateUser).not.toHaveBeenCalled();
      expect(mockClientKeyService.clear).toHaveBeenCalledOnce();
      expect(component['form']().disabled()).toBe(false);
    });

    it('should not navigate when updateUser fails', async () => {
      mockUpdateUser.mockRejectedValue(new Error('Update failed'));

      await submit(component['form']);

      expect(navigateSpy).not.toHaveBeenCalled();
      expect(mockClientKeyService.clear).not.toHaveBeenCalled();
      expect(component['errorMessage']()).toContain(
        "Quelque chose n'a pas fonctionné",
      );
    });

    it('should clear an existing candidate when its vault validation fails', async () => {
      mockEncryptionApi.setupRecoveryKey$.mockReturnValue(
        throwError(() =>
          apiError(API_ERROR_CODES.RECOVERY_KEY_ALREADY_EXISTS, 409),
        ),
      );
      mockEncryptionApi.validateKey$.mockReturnValue(
        throwError(() => apiError(API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED)),
      );

      await submit(component['form']);

      expect(mockClientKeyService.clear).toHaveBeenCalledOnce();
      expect(mockEncryptionApi.regenerateRecoveryKey$).not.toHaveBeenCalled();
      expect(mockUpdateUser).not.toHaveBeenCalled();
    });

    it('should retry user metadata without rotating a confirmed recovery key', async () => {
      mockEncryptionApi.setupRecoveryKey$
        .mockReturnValueOnce(of({ recoveryKey: 'ABCD-EFGH-IJKL-MNOP' }))
        .mockReturnValueOnce(
          throwError(() =>
            apiError(API_ERROR_CODES.RECOVERY_KEY_ALREADY_EXISTS, 409),
          ),
        );
      mockUpdateUser
        .mockRejectedValueOnce(new Error('Update failed'))
        .mockResolvedValueOnce({ data: {}, error: null });

      await submit(component['form']);

      expect(component['form']().disabled()).toBe(true);
      expect(component['form'].vaultCode().disabled()).toBe(true);
      expect(component['form'].confirmCode().disabled()).toBe(true);
      expect(component['form'].rememberDevice().disabled()).toBe(true);
      expect(component['form']().valid()).toBe(true);

      await submit(component['form']);

      expect(mockEncryptionApi.getSalt$).toHaveBeenCalledOnce();
      expect(deriveClientKeySpy).toHaveBeenCalledOnce();
      expect(mockClientKeyService.setDirectKey).toHaveBeenCalledOnce();
      expect(mockEncryptionApi.setupRecoveryKey$).toHaveBeenCalledOnce();
      expect(mockDialog.open).toHaveBeenCalledOnce();
      expect(mockEncryptionApi.validateKey$).not.toHaveBeenCalled();
      expect(mockEncryptionApi.regenerateRecoveryKey$).not.toHaveBeenCalled();
      expect(mockUpdateUser).toHaveBeenCalledTimes(2);
      expect(navigateSpy).toHaveBeenCalledOnce();
    });

    it('should keep setup single-flight until navigation completes', async () => {
      let resolveNavigation!: (value: boolean) => void;
      navigateSpy.mockReturnValue(
        new Promise<boolean>((resolve) => {
          resolveNavigation = resolve;
        }),
      );

      const firstSubmit = submit(component['form']);
      await vi.waitFor(() => expect(navigateSpy).toHaveBeenCalledOnce());

      const secondSubmit = submit(component['form']);

      expect(mockEncryptionApi.getSalt$).toHaveBeenCalledOnce();
      expect(mockEncryptionApi.setupRecoveryKey$).toHaveBeenCalledOnce();
      expect(mockDialog.open).toHaveBeenCalledOnce();

      resolveNavigation(true);
      await Promise.all([firstSubmit, secondSubmit]);
    });

    it('should safely regenerate recovery for a fresh existing setup', async () => {
      mockEncryptionApi.setupRecoveryKey$.mockReturnValue(
        throwError(() =>
          apiError(API_ERROR_CODES.RECOVERY_KEY_ALREADY_EXISTS, 409),
        ),
      );

      await submit(component['form']);

      expect(mockEncryptionApi.validateKey$).toHaveBeenCalledWith(
        'abcd'.repeat(16),
      );
      expect(mockEncryptionApi.regenerateRecoveryKey$).toHaveBeenCalledOnce();
      expect(mockDialog.open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          data: { recoveryKey: 'WXYZ-1234-5678-90AB' },
        }),
      );
      expect(mockUpdateUser).toHaveBeenCalledOnce();
      expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']);
    });

    it('should not call setupRecoveryKey when setDirectKey throws', async () => {
      mockClientKeyService.setDirectKey.mockImplementation(() => {
        throw new Error('Invalid client key hex');
      });

      await submit(component['form']);

      expect(mockEncryptionApi.setupRecoveryKey$).not.toHaveBeenCalled();
      expect(mockUpdateUser).not.toHaveBeenCalled();
    });
  });

  it('should sign out from the logout button, once', async () => {
    await fixture.whenStable();
    const button = fixture.nativeElement.querySelector(
      '[data-testid="setup-vault-code-logout-button"]',
    ) as HTMLButtonElement;

    button.click();

    expect(logoutFlow.run).toHaveBeenCalledExactlyOnceWith('vault_code');

    logoutFlow.isRunning.set(true);
    await fixture.whenStable();
    expect(button.disabled).toBe(true);
  });
});
