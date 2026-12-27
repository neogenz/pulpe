import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { AuthSessionService, AuthStore } from '@core/auth';

import ResetPassword from './reset-password';
import { PASSWORD_MIN_LENGTH } from 'pulpe-shared';

describe('ResetPassword', () => {
  let fixture: ComponentFixture<ResetPassword>;
  let component: ResetPassword;
  let mockAuthSessionService: { updatePassword: ReturnType<typeof vi.fn> };
  let mockAuthStore: {
    isLoading: ReturnType<typeof vi.fn>;
    isAuthenticated: ReturnType<typeof vi.fn>;
    isOAuthOnly: ReturnType<typeof vi.fn>;
  };
  let navigateSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    mockAuthSessionService = {
      updatePassword: vi.fn(),
    };

    mockAuthStore = {
      isLoading: vi.fn().mockReturnValue(false),
      isAuthenticated: vi.fn().mockReturnValue(true),
      isOAuthOnly: vi.fn().mockReturnValue(false),
    };

    await TestBed.configureTestingModule({
      imports: [ResetPassword],
      providers: [
        provideRouter([]),
        { provide: AuthSessionService, useValue: mockAuthSessionService },
        { provide: AuthStore, useValue: mockAuthStore },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ResetPassword);
    component = fixture.componentInstance;

    const router = TestBed.inject(Router);
    navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  async function fillFormViaDom(
    password: string,
    confirmPassword: string,
  ): Promise<void> {
    const passwordInput = fixture.nativeElement.querySelector(
      '[data-testid="new-password-input"]',
    ) as HTMLInputElement;
    passwordInput.value = password;
    passwordInput.dispatchEvent(new Event('input'));

    const confirmInput = fixture.nativeElement.querySelector(
      '[data-testid="confirm-password-input"]',
    ) as HTMLInputElement;
    confirmInput.value = confirmPassword;
    confirmInput.dispatchEvent(new Event('input'));

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function fillValidForm(): Promise<void> {
    await fillFormViaDom('newpassword123', 'newpassword123');
  }

  async function submitFormViaDom(): Promise<void> {
    fixture.nativeElement
      .querySelector('[data-testid="reset-password-form"]')
      .dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function isSubmitDisabled(): boolean {
    return fixture.nativeElement.querySelector(
      '[data-testid="reset-password-submit-button"]',
    ).disabled;
  }

  function getPasswordInputType(): string {
    const input = fixture.nativeElement.querySelector(
      '[data-testid="new-password-input"]',
    ) as HTMLInputElement;
    return input.type;
  }

  function getConfirmPasswordInputType(): string {
    const input = fixture.nativeElement.querySelector(
      '[data-testid="confirm-password-input"]',
    ) as HTMLInputElement;
    return input.type;
  }

  describe('Session Check', () => {
    it('should set isSessionValid to false when not authenticated', () => {
      mockAuthStore.isAuthenticated.mockReturnValue(false);

      const newComponent =
        TestBed.createComponent(ResetPassword).componentInstance;

      expect(newComponent['isSessionValid']()).toBe(false);
    });

    it('should not show spinner after session check completes', () => {
      expect(fixture.nativeElement.querySelector('mat-spinner')).toBeFalsy();
    });
  });

  describe('OAuth user blocked', () => {
    it('should show blocked message when user is OAuth-only', async () => {
      mockAuthStore.isOAuthOnly.mockReturnValue(true);
      const oauthFixture = TestBed.createComponent(ResetPassword);
      oauthFixture.detectChanges();
      await oauthFixture.whenStable();
      oauthFixture.detectChanges();

      expect(
        oauthFixture.nativeElement.querySelector(
          '[data-testid="oauth-user-blocked"]',
        ),
      ).toBeTruthy();
      expect(
        oauthFixture.nativeElement.querySelector(
          '[data-testid="reset-password-form"]',
        ),
      ).toBeFalsy();
    });
  });

  describe('Default Values', () => {
    it('should have password fields hidden by default', () => {
      expect(getPasswordInputType()).toBe('password');
      expect(getConfirmPasswordInputType()).toBe('password');
    });

    it('should have no error message by default', () => {
      const alert = fixture.nativeElement.querySelector(
        'pulpe-error-alert span',
      );
      expect(alert?.textContent?.trim() ?? '').toBe('');
    });
  });

  describe('Form Validation', () => {
    it('should keep submit button disabled when newPassword is empty', async () => {
      await fillFormViaDom('', 'newpassword123');
      expect(isSubmitDisabled()).toBe(true);
    });

    it('should use PASSWORD_MIN_LENGTH constant for validation', async () => {
      const shortPassword = 'a'.repeat(PASSWORD_MIN_LENGTH - 1);
      const validPassword = 'a'.repeat(PASSWORD_MIN_LENGTH);

      await fillFormViaDom(shortPassword, shortPassword);
      expect(isSubmitDisabled()).toBe(true);

      await fillFormViaDom(validPassword, validPassword);
      expect(isSubmitDisabled()).toBe(false);
    });

    it('should keep submit button disabled when confirmPassword is empty', async () => {
      await fillFormViaDom('newpassword123', '');
      expect(isSubmitDisabled()).toBe(true);
    });
  });

  describe('passwordsMatchValidator', () => {
    it('should disable submit when passwords do not match', async () => {
      await fillFormViaDom('newpassword123', 'differentpassword');
      expect(isSubmitDisabled()).toBe(true);
    });

    it('should show mismatch error in DOM after submit attempt', async () => {
      await fillFormViaDom('newpassword123', 'differentpassword');
      await submitFormViaDom();

      const matErrors = fixture.nativeElement.querySelectorAll('mat-error');
      const texts = Array.from(matErrors as NodeListOf<Element>).map((el) =>
        el.textContent?.trim(),
      );
      expect(texts.some((t) => t?.includes('ne correspondent pas'))).toBe(true);
    });
  });

  describe('clearError', () => {
    it('should clear error message when typing into password field', () => {
      component['errorMessage'].set('Some error');
      expect(component['errorMessage']()).toBe('Some error');

      const passwordInput = fixture.nativeElement.querySelector(
        '[data-testid="new-password-input"]',
      ) as HTMLInputElement;
      passwordInput.dispatchEvent(new Event('input', { bubbles: true }));

      expect(component['errorMessage']()).toBe('');
    });
  });

  describe('onSubmit - Invalid Form', () => {
    it('should not call updatePassword when form is invalid', async () => {
      await submitFormViaDom();

      expect(mockAuthSessionService.updatePassword).not.toHaveBeenCalled();
    });

    it.each([
      ['', 'Ton nouveau mot de passe est nécessaire'],
      ['short', '8 caractères minimum'],
    ])(
      'should say what is wrong with the new password "%s"',
      async (password, message) => {
        await fillFormViaDom(password, password);
        await submitFormViaDom();
        fixture.detectChanges();

        expect(
          fixture.nativeElement.querySelector('mat-error')?.textContent.trim(),
        ).toBe(message);
      },
    );
  });

  it('should lock the fields while the request runs', async () => {
    await fillValidForm();
    mockAuthSessionService.updatePassword.mockReturnValue(
      new Promise(() => undefined),
    );

    await submitFormViaDom();
    await fixture.whenStable();

    expect(
      fixture.nativeElement.querySelectorAll('input:disabled'),
    ).toHaveLength(2);
  });

  it('should save the new password and open the dashboard', async () => {
    await fillValidForm();
    component['errorMessage'].set('Previous error');
    mockAuthSessionService.updatePassword.mockResolvedValue({ success: true });

    await submitFormViaDom();

    await vi.waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']),
    );
    expect(mockAuthSessionService.updatePassword).toHaveBeenCalledWith(
      'newpassword123',
    );
    expect(component['errorMessage']()).toBe('');
  });

  it('should say why the password was refused and stay on the page', async () => {
    await fillValidForm();
    mockAuthSessionService.updatePassword.mockResolvedValue({
      success: false,
      error: 'Password update failed',
    });

    await submitFormViaDom();

    await vi.waitFor(() =>
      expect(component['errorMessage']()).toBe('Password update failed'),
    );
    expect(navigateSpy).not.toHaveBeenCalled();
  });
});
