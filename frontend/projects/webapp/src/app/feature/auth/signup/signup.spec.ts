import { provideZonelessChangeDetection } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { submit } from '@angular/forms/signals';
import { provideRouter, Router } from '@angular/router';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { ANALYTICS_EVENTS } from 'pulpe-shared';
import {
  AuthCredentialsService,
  AuthOAuthService,
  PASSWORD_MIN_LENGTH,
} from '@core/auth';
import { PostHogService } from '@core/analytics/posthog';
import { Logger } from '@core/logging/logger';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';

import Signup from './signup';

describe('Signup', () => {
  let component: Signup;
  let fixture: ComponentFixture<Signup>;
  let mockAuthCredentials: { signUpWithEmail: ReturnType<typeof vi.fn> };
  let mockLogger: {
    error: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    debug: ReturnType<typeof vi.fn>;
  };
  let mockPostHogService: {
    captureEvent: ReturnType<typeof vi.fn>;
    enableTracking: ReturnType<typeof vi.fn>;
    setPendingSignupMethod: ReturnType<typeof vi.fn>;
    clearPendingSignupMethod: ReturnType<typeof vi.fn>;
  };
  let navigateSpy: ReturnType<typeof vi.fn>;
  const authOAuth = { signInWithOAuth: vi.fn() };

  beforeEach(async () => {
    mockAuthCredentials = {
      signUpWithEmail: vi.fn(),
    };

    mockLogger = {
      error: vi.fn(),
      warn: vi.fn(),
      debug: vi.fn(),
    };

    mockPostHogService = {
      captureEvent: vi.fn(),
      enableTracking: vi.fn(),
      setPendingSignupMethod: vi.fn(),
      clearPendingSignupMethod: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [Signup],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        ...provideTranslocoForTest(),
        { provide: AuthCredentialsService, useValue: mockAuthCredentials },
        { provide: AuthOAuthService, useValue: authOAuth },
        { provide: Logger, useValue: mockLogger },
        { provide: PostHogService, useValue: mockPostHogService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Signup);
    component = fixture.componentInstance;

    const router = TestBed.inject(Router);
    navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  function fillValidForm(): void {
    component['signupForm']().value.set({
      email: 'test@example.com',
      password: 'password123',
    });
  }

  describe('Component Structure', () => {
    it('should create successfully', () => {
      expect(component).toBeTruthy();
    });

    it('should disclose the three onboarding stages with account active', () => {
      fixture.detectChanges();

      const journey = fixture.nativeElement.querySelector(
        '[data-testid="onboarding-journey"]',
      ) as HTMLElement;

      expect(journey.textContent).toContain('Compte');
      expect(journey.textContent).toContain('Sécurité');
      expect(journey.textContent).toContain('Premier budget');
      expect(journey.getAttribute('aria-label')).toBe(
        'Création de ton espace : étape 1 sur 3',
      );
      expect(
        journey.querySelector('[aria-current="step"]')?.textContent,
      ).toContain('Compte');
    });

    it('should make no unsupported time promise', () => {
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).not.toContain('2 minutes');
    });
  });

  describe('Default Values', () => {
    it('should have isSubmitting false by default', () => {
      expect(component['signupForm']().submitting()).toBe(false);
    });

    it('should have errorMessage empty by default', () => {
      expect(component['errorMessage']()).toBe('');
    });
  });

  describe('Form Validation', () => {
    const errorsOf = (field: 'email' | 'password', value: string) => {
      const state = component['signupForm'][field]();
      state.value.set(value);
      return state.errors().map((error) => error.kind);
    };

    it('should require both fields', () => {
      expect(errorsOf('email', '')).toEqual(['required']);
      expect(errorsOf('password', '')).toContain('required');
    });

    it.each(['invalid-email', 'foo@bar.c', 'a@b'])(
      'should refuse the address %s',
      (address) => {
        expect(errorsOf('email', address)).toContain('email');
      },
    );

    it('should accept a complete address', () => {
      expect(errorsOf('email', 'valid@email.com')).toEqual([]);
    });

    it.each([
      ['too short', `a1${'a'.repeat(PASSWORD_MIN_LENGTH - 3)}`, ['minLength']],
      ['without a digit', 'onlyLettersHere', ['pattern']],
      ['without a letter', '1234567890', ['pattern']],
      ['long enough with both', 'lettersAnd1', []],
    ])('should check a password %s (iOS parity)', (_, password, errors) => {
      expect(errorsOf('password', password)).toEqual(errors);
    });
  });

  describe('clearMessages', () => {
    it('should reset errorMessage to empty string', () => {
      component['errorMessage'].set('Some error');
      component['clearMessages']();
      expect(component['errorMessage']()).toBe('');
    });
  });

  describe('signUp - Invalid Form', () => {
    it('should not submit when form is invalid', async () => {
      await submit(component['signupForm']);
      expect(mockAuthCredentials.signUpWithEmail).not.toHaveBeenCalled();
    });

    it('should show the error of each field when invalid', async () => {
      await submit(component['signupForm']);

      await fixture.whenStable();

      const errors = [
        ...fixture.nativeElement.querySelectorAll('mat-error'),
      ].map((error: Element) => error.textContent?.trim());
      expect(errors).toEqual([
        'Ton email est nécessaire pour continuer',
        'Ton mot de passe est nécessaire',
      ]);
    });

    it('should set error message when form is invalid', async () => {
      await submit(component['signupForm']);
      expect(component['errorMessage']()).toBe(
        'Quelques champs à vérifier avant de continuer',
      );
    });
  });

  describe('signUp - address only the server would refuse', () => {
    it('should say so under the field and leave the form open', async () => {
      component['signupForm']().value.set({
        email: 'foo@bar.c',
        password: 'password123',
      });

      await submit(component['signupForm']);

      expect(mockAuthCredentials.signUpWithEmail).not.toHaveBeenCalled();
      expect(component['signupForm']().submitting()).toBe(false);
      expect(component['emailErrors']().email).toBe(true);
      expect(component['errorMessage']()).not.toBe('');
    });
  });

  describe('signUp - Valid Form', () => {
    beforeEach(() => {
      fillValidForm();
    });

    it('should set isSubmitting to true when called', async () => {
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({ success: true });

      const promise = submit(component['signupForm']);
      expect(component['signupForm']().submitting()).toBe(true);

      await promise;
    });

    it('should clear error message before submitting', async () => {
      component['errorMessage'].set('Previous error');
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({ success: true });

      await submit(component['signupForm']);

      expect(component['errorMessage']()).toBe('');
    });

    it('should call authService.signUpWithEmail with correct params', async () => {
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({ success: true });

      await submit(component['signupForm']);

      expect(mockAuthCredentials.signUpWithEmail).toHaveBeenCalledWith(
        'test@example.com',
        'password123',
      );
    });

    it('should reset isSubmitting after signUp completes (finally block)', async () => {
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({ success: true });

      await submit(component['signupForm']);

      expect(component['signupForm']().submitting()).toBe(false);
    });
  });

  describe('signUp - API Failure', () => {
    beforeEach(() => {
      fillValidForm();
    });

    it('should set error message from API response', async () => {
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({
        success: false,
        error: 'Email déjà utilisé',
      });

      await submit(component['signupForm']);

      expect(component['errorMessage']()).toBe('Email déjà utilisé');
    });

    it('should set default error message when no error in response', async () => {
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({ success: false });

      await submit(component['signupForm']);

      expect(component['errorMessage']()).toBe(
        'La création du compte a échoué — réessaie',
      );
    });

    it('should reset isSubmitting on failure', async () => {
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({ success: false });

      await submit(component['signupForm']);

      expect(component['signupForm']().submitting()).toBe(false);
    });
  });

  describe('signUp - Exception', () => {
    beforeEach(() => {
      fillValidForm();
    });

    it('should set generic error message on exception', async () => {
      mockAuthCredentials.signUpWithEmail.mockRejectedValue(
        new Error('Network error'),
      );

      await submit(component['signupForm']);

      expect(component['errorMessage']()).toBe(
        "Quelque chose n'a pas fonctionné — réessaie",
      );
    });

    it('should log error on exception', async () => {
      const error = new Error('Network error');
      mockAuthCredentials.signUpWithEmail.mockRejectedValue(error);

      await submit(component['signupForm']);

      expect(mockLogger.error).toHaveBeenCalledWith(
        'Erreur lors de la création du compte:',
        error,
      );
    });

    it('should reset isSubmitting on exception', async () => {
      mockAuthCredentials.signUpWithEmail.mockRejectedValue(
        new Error('Network error'),
      );

      await submit(component['signupForm']);

      expect(component['signupForm']().submitting()).toBe(false);
    });
  });

  describe('signUp - Navigation after Success', () => {
    beforeEach(() => {
      fillValidForm();
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({ success: true });
    });

    it('should navigate to dashboard after successful signup', async () => {
      await submit(component['signupForm']);
      expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']);
    });

    it('should not navigate when signup fails', async () => {
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({
        success: false,
        error: 'Email already exists',
      });

      await submit(component['signupForm']);

      expect(navigateSpy).not.toHaveBeenCalled();
    });
  });

  describe('signUp - PostHog tracking', () => {
    it('counts a signup started with a provider, and shows its refusal', async () => {
      authOAuth.signInWithOAuth.mockResolvedValue({
        success: false,
        error: 'provider indisponible',
      });
      await fixture.whenStable();

      fixture.nativeElement
        .querySelector('[data-testid="google-signup-button"]')
        .click();
      await fixture.whenStable();

      expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
        ANALYTICS_EVENTS.SIGNUP_STARTED,
        { method: 'google' },
      );
      expect(component['errorMessage']()).toBe('provider indisponible');
    });

    beforeEach(() => {
      fillValidForm();
    });

    it('should call enableTracking on successful signup', async () => {
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({ success: true });

      await submit(component['signupForm']);

      expect(mockPostHogService.enableTracking).toHaveBeenCalled();
    });

    it('should call captureEvent with signup_completed on successful signup', async () => {
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({ success: true });

      await submit(component['signupForm']);

      expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
        'signup_completed',
        { method: 'email' },
      );
    });

    it('should not call enableTracking when signup fails', async () => {
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({
        success: false,
        error: 'Email déjà utilisé',
      });

      await submit(component['signupForm']);

      expect(mockPostHogService.enableTracking).not.toHaveBeenCalled();
    });

    it('should not call captureEvent when signup fails', async () => {
      mockAuthCredentials.signUpWithEmail.mockResolvedValue({
        success: false,
        error: 'Email déjà utilisé',
      });

      await submit(component['signupForm']);

      expect(mockPostHogService.captureEvent).not.toHaveBeenCalled();
    });
  });
});
