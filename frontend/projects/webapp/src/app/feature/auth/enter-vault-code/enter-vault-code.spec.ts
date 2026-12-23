import { provideZonelessChangeDetection } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { of, throwError } from 'rxjs';
import { ANALYTICS_EVENTS, API_ERROR_CODES } from 'pulpe-shared';

import {
  ClientKeyService,
  DERIVE_CLIENT_KEY,
  EncryptionApi,
} from '@core/encryption';
import { ApiError } from '@core/api/api-error';
import { Logger } from '@core/logging/logger';
import { AuthSessionService } from '@core/auth/auth-session.service';
import { PostHogService } from '@core/analytics/posthog';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';

import { LogoutDialog } from '@ui/dialogs/logout-dialog';

import EnterVaultCode from './enter-vault-code';

describe('EnterVaultCode', () => {
  let fixture: ComponentFixture<EnterVaultCode>;
  let component: EnterVaultCode;
  let mockClientKeyService: { setDirectKey: ReturnType<typeof vi.fn> };
  let mockEncryptionApi: {
    getSalt$: ReturnType<typeof vi.fn>;
    validateKey$: ReturnType<typeof vi.fn>;
  };
  let mockLogger: {
    debug: ReturnType<typeof vi.fn>;
    info: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
  };
  let mockPostHogService: { captureEvent: ReturnType<typeof vi.fn> };
  let navigateSpy: ReturnType<typeof vi.fn>;
  let deriveClientKeySpy: Mock;

  beforeEach(async () => {
    deriveClientKeySpy = vi.fn().mockResolvedValue('abcd'.repeat(16));

    mockClientKeyService = {
      setDirectKey: vi.fn(),
    };

    mockEncryptionApi = {
      getSalt$: vi
        .fn()
        .mockReturnValue(of({ salt: 'salt-value', kdfIterations: 100000 })),
      validateKey$: vi.fn().mockReturnValue(of(undefined)),
    };

    mockLogger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    mockPostHogService = {
      captureEvent: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [EnterVaultCode],
      providers: [
        provideZonelessChangeDetection(),
        provideAnimationsAsync(),
        provideRouter([]),
        ...provideTranslocoForTest(),
        { provide: DERIVE_CLIENT_KEY, useValue: deriveClientKeySpy },
        { provide: ClientKeyService, useValue: mockClientKeyService },
        { provide: EncryptionApi, useValue: mockEncryptionApi },
        { provide: Logger, useValue: mockLogger },
        { provide: PostHogService, useValue: mockPostHogService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(EnterVaultCode);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();

    const router = TestBed.inject(Router);
    navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  function fillFormViaDom(code: string): void {
    const input = fixture.nativeElement.querySelector(
      '[data-testid="vault-code-input"]',
    ) as HTMLInputElement;
    input.value = code;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function getVaultCodeInput(): HTMLInputElement {
    return fixture.nativeElement.querySelector(
      '[data-testid="vault-code-input"]',
    ) as HTMLInputElement;
  }

  describe('Component Structure', () => {
    it('should create successfully', () => {
      expect(component).toBeTruthy();
    });

    it('should render vault code input and remember device checkbox', () => {
      const codeInput = fixture.nativeElement.querySelector(
        '[data-testid="vault-code-input"]',
      );
      const checkbox = fixture.nativeElement.querySelector(
        '[data-testid="remember-device-checkbox"]',
      );
      expect(codeInput).toBeTruthy();
      expect(checkbox).toBeTruthy();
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

  describe('Dialogs left open', () => {
    it('should close them when the page takes over', async () => {
      const dialog = TestBed.inject(MatDialog);
      dialog.open(LogoutDialog);

      TestBed.createComponent(EnterVaultCode);

      await vi.waitFor(() => expect(dialog.openDialogs).toHaveLength(0));
    });
  });

  describe('Form Validation', () => {
    it('should be invalid when vaultCode is empty', () => {
      fillFormViaDom('');
      expect(component['form'].valid).toBe(false);
    });

    it('should be invalid when vaultCode is too short', () => {
      fillFormViaDom('123');
      expect(component['form'].valid).toBe(false);
    });

    it('should be valid when vaultCode is exactly 4 digits', () => {
      component['form'].controls.vaultCode.setValue('1234', {
        emitEvent: false,
      });
      expect(component['form'].valid).toBe(true);
    });

    it('should be invalid for non-numeric vaultCode', () => {
      fillFormViaDom('abcd');
      expect(component['form'].valid).toBe(false);
    });
  });

  describe('Auto-submit', () => {
    it('should auto-submit when 4 digits are entered', async () => {
      component['form'].controls.vaultCode.setValue('1234');
      fixture.detectChanges();
      await fixture.whenStable();

      await vi.waitFor(() =>
        expect(mockEncryptionApi.getSalt$).toHaveBeenCalled(),
      );
    });

    it('should not auto-submit for less than 4 digits', async () => {
      component['form'].controls.vaultCode.setValue('123');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(mockEncryptionApi.getSalt$).not.toHaveBeenCalled();
    });

    it('should not render a submit button', () => {
      const submitButton = fixture.nativeElement.querySelector(
        '[data-testid="enter-vault-code-submit-button"]',
      );
      expect(submitButton).toBeNull();
    });
  });

  async function triggerAutoSubmit(): Promise<void> {
    component['form'].controls.vaultCode.setValue('1234');
    fixture.detectChanges();
    await fixture.whenStable();
  }

  describe('onSubmit - Valid Form', () => {
    it('should call getSalt$ to get encryption salt', async () => {
      await triggerAutoSubmit();
      await vi.waitFor(() =>
        expect(mockEncryptionApi.getSalt$).toHaveBeenCalled(),
      );
    });

    it('should call deriveClientKey with vault code and salt', async () => {
      await triggerAutoSubmit();
      await vi.waitFor(() =>
        expect(deriveClientKeySpy).toHaveBeenCalledWith(
          '1234',
          'salt-value',
          100000,
        ),
      );
    });

    it('should call validateKey$ with derived client key', async () => {
      await triggerAutoSubmit();
      await vi.waitFor(() =>
        expect(mockEncryptionApi.validateKey$).toHaveBeenCalledWith(
          'abcd'.repeat(16),
        ),
      );
    });

    it('should call setDirectKey with derived client key and rememberDevice value', async () => {
      await triggerAutoSubmit();
      await vi.waitFor(() =>
        expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
          'abcd'.repeat(16),
          false,
        ),
      );
    });

    it('should use localStorage when rememberDevice is checked', async () => {
      const checkbox = fixture.nativeElement.querySelector(
        '[data-testid="remember-device-checkbox"] input',
      ) as HTMLInputElement;
      checkbox.click();
      fixture.detectChanges();
      await fixture.whenStable();

      await triggerAutoSubmit();
      await vi.waitFor(() =>
        expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
          'abcd'.repeat(16),
          true,
        ),
      );
    });

    it('should navigate to dashboard after successful submission', async () => {
      await triggerAutoSubmit();
      await vi.waitFor(() =>
        expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']),
      );
    });

    it('should capture pin_entered on successful submission', async () => {
      await triggerAutoSubmit();
      await vi.waitFor(() =>
        expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
          ANALYTICS_EVENTS.PIN_ENTERED,
        ),
      );
    });

    it('should reset isSubmitting after onSubmit completes', async () => {
      await triggerAutoSubmit();
      await vi.waitFor(() => expect(component['isSubmitting']()).toBe(false));
    });
  });

  describe('onSubmit - Error Handling', () => {
    it('should show error message on submission failure', async () => {
      mockEncryptionApi.getSalt$.mockReturnValue(
        throwError(() => new Error('Network error')),
      );
      await triggerAutoSubmit();

      await vi.waitFor(() =>
        expect(component['errorMessage']()).toContain(
          "Quelque chose n'a pas fonctionné",
        ),
      );
    });

    it('should not navigate on error', async () => {
      mockEncryptionApi.getSalt$.mockReturnValue(
        throwError(() => new Error('Network error')),
      );
      await triggerAutoSubmit();

      await vi.waitFor(() => expect(component['errorMessage']()).not.toBe(''));
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('should not call captureEvent when submission fails', async () => {
      mockEncryptionApi.getSalt$.mockReturnValue(
        throwError(() => new Error('Network error')),
      );
      await triggerAutoSubmit();

      await vi.waitFor(() => expect(component['errorMessage']()).not.toBe(''));
      expect(mockPostHogService.captureEvent).not.toHaveBeenCalled();
    });
  });

  describe('onSubmit - Error recovery', () => {
    it('should clear PIN value after a submission error', async () => {
      mockEncryptionApi.getSalt$.mockReturnValue(
        throwError(() => new Error('Network error')),
      );
      await triggerAutoSubmit();

      await vi.waitFor(() => expect(component['errorMessage']()).not.toBe(''));

      expect(component['form'].controls.vaultCode.value).toBe('');
    });

    it('should allow retry after error (error then re-enter succeeds)', async () => {
      mockEncryptionApi.getSalt$.mockReturnValueOnce(
        throwError(() => new Error('Network error')),
      );
      await triggerAutoSubmit();

      await vi.waitFor(() => expect(component['errorMessage']()).not.toBe(''));

      mockEncryptionApi.getSalt$.mockReturnValue(
        of({ salt: 'salt-value', kdfIterations: 100000 }),
      );

      await triggerAutoSubmit();

      await vi.waitFor(() =>
        expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']),
      );
    });
  });

  describe('onSubmit - HTTP errors', () => {
    it('should show specific error when validateKey$ returns HTTP 400', async () => {
      mockEncryptionApi.validateKey$.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({ status: 400, statusText: 'Bad Request' }),
        ),
      );
      await triggerAutoSubmit();

      await vi.waitFor(() =>
        expect(component['errorMessage']()).toContain(
          'Ce code ne semble pas correct',
        ),
      );
    });

    it('should not store key or navigate when validateKey$ returns HTTP 400', async () => {
      mockEncryptionApi.validateKey$.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({ status: 400, statusText: 'Bad Request' }),
        ),
      );
      await triggerAutoSubmit();

      await vi.waitFor(() =>
        expect(component['errorMessage']()).toContain(
          'Ce code ne semble pas correct',
        ),
      );
      expect(mockClientKeyService.setDirectKey).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('should show generic error when getSalt$ returns HTTP 500', async () => {
      mockEncryptionApi.getSalt$.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 500,
              statusText: 'Server Error',
            }),
        ),
      );
      await triggerAutoSubmit();

      await vi.waitFor(() =>
        expect(component['errorMessage']()).toContain(
          "Quelque chose n'a pas fonctionné",
        ),
      );
    });

    it('should show rate-limit error when validateKey$ returns HTTP 429', async () => {
      mockEncryptionApi.validateKey$.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 429,
              statusText: 'Too Many Requests',
            }),
        ),
      );
      await triggerAutoSubmit();

      await vi.waitFor(() =>
        expect(component['errorMessage']()).toBe(
          'Trop de tentatives, patiente quelques minutes',
        ),
      );
    });
  });

  describe('onSubmit - ApiError handling', () => {
    it('should show precise incorrect PIN error when validateKey$ throws ApiError with ERR_ENCRYPTION_KEY_CHECK_FAILED', async () => {
      mockEncryptionApi.validateKey$.mockReturnValue(
        throwError(
          () =>
            new ApiError(
              'Client key verification failed',
              API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED,
              400,
              null,
            ),
        ),
      );
      await triggerAutoSubmit();

      await vi.waitFor(() =>
        expect(component['errorMessage']()).toBe(
          'Code PIN incorrect — réessaie',
        ),
      );
    });

    it('should keep generic message when validateKey$ throws ApiError 400 without key-check code', async () => {
      mockEncryptionApi.validateKey$.mockReturnValue(
        throwError(() => new ApiError('Bad request', 'ERR_INVALID', 400, null)),
      );
      await triggerAutoSubmit();

      await vi.waitFor(() =>
        expect(component['errorMessage']()).toContain(
          'Ce code ne semble pas correct',
        ),
      );
    });

    it('should show generic error when validateKey$ throws ApiError with status 500', async () => {
      mockEncryptionApi.validateKey$.mockReturnValue(
        throwError(() => new ApiError('Server error', undefined, 500, null)),
      );
      await triggerAutoSubmit();

      await vi.waitFor(() =>
        expect(component['errorMessage']()).toContain(
          "Quelque chose n'a pas fonctionné",
        ),
      );
    });
  });

  describe('Logout Button', () => {
    let mockAuthSession: {
      signOut: ReturnType<typeof vi.fn>;
    };

    beforeEach(async () => {
      mockAuthSession = {
        signOut: vi.fn().mockResolvedValue(undefined),
      };

      await TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [EnterVaultCode],
        providers: [
          provideZonelessChangeDetection(),
          provideAnimationsAsync(),
          provideRouter([]),
          ...provideTranslocoForTest(),
          { provide: DERIVE_CLIENT_KEY, useValue: deriveClientKeySpy },
          { provide: ClientKeyService, useValue: mockClientKeyService },
          { provide: EncryptionApi, useValue: mockEncryptionApi },
          { provide: AuthSessionService, useValue: mockAuthSession },
          { provide: Logger, useValue: mockLogger },
        ],
      }).compileComponents();

      const logoutFixture = TestBed.createComponent(EnterVaultCode);
      logoutFixture.detectChanges();
      await logoutFixture.whenStable();

      component = logoutFixture.componentInstance;
      fixture = logoutFixture;
    });

    it('should call authSession.signOut when logout button is clicked', async () => {
      vi.spyOn(window, 'location', 'get').mockReturnValue({
        ...window.location,
        href: '/',
      });

      const logoutButton = fixture.nativeElement.querySelector(
        '[data-testid="vault-code-logout-button"]',
      ) as HTMLButtonElement;
      logoutButton.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(mockAuthSession.signOut).toHaveBeenCalled();
    });
  });

  describe('Navigation Links', () => {
    it('should have "Code perdu?" link with correct routerLink', () => {
      const link = fixture.nativeElement.querySelector(
        '[data-testid="lost-code-link"]',
      );
      expect(link).toBeTruthy();
      expect(link.textContent).toContain('Code perdu');
    });
  });

  describe('PIN Visibility Toggle', () => {
    it('should start with password type (hidden)', () => {
      const input = getVaultCodeInput();
      expect(input.type).toBe('password');
    });

    it('should toggle input type when visibility button is clicked', async () => {
      const input = getVaultCodeInput();
      expect(input.type).toBe('password');

      const toggleButton = fixture.nativeElement.querySelector(
        'mat-form-field button[type="button"]',
      ) as HTMLButtonElement;
      toggleButton.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(input.type).toBe('text');

      toggleButton.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(input.type).toBe('password');
    });
  });
});
