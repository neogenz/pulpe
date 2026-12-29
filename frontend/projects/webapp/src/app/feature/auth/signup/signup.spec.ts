import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { submit } from '@angular/forms/signals';
import { provideRouter, Router } from '@angular/router';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { ANALYTICS_EVENTS, PASSWORD_MIN_LENGTH } from 'pulpe-shared';
import { AuthCredentialsService, AuthOAuthService } from '@core/auth';
import { PostHogService } from '@core/analytics/posthog';

import Signup from './signup';

describe('Signup', () => {
  let component: Signup;
  let fixture: ComponentFixture<Signup>;
  let mockAuthCredentials: { signUpWithEmail: ReturnType<typeof vi.fn> };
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

    mockPostHogService = {
      captureEvent: vi.fn(),
      enableTracking: vi.fn(),
      setPendingSignupMethod: vi.fn(),
      clearPendingSignupMethod: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [Signup],
      providers: [
        provideRouter([]),
        { provide: AuthCredentialsService, useValue: mockAuthCredentials },
        { provide: AuthOAuthService, useValue: authOAuth },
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

  describe('what the page says', () => {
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

  it('should create the account, count the signup and open the dashboard', async () => {
    fillValidForm();
    component['errorMessage'].set('Previous error');
    mockAuthCredentials.signUpWithEmail.mockResolvedValue({ success: true });

    await submit(component['signupForm']);

    expect(mockAuthCredentials.signUpWithEmail).toHaveBeenCalledWith(
      'test@example.com',
      'password123',
    );
    expect(mockPostHogService.enableTracking).toHaveBeenCalledOnce();
    expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
      'signup_completed',
      { method: 'email' },
    );
    expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']);
    expect(component['errorMessage']()).toBe('');
  });

  it('should say why the account was refused, and count nothing', async () => {
    fillValidForm();
    mockAuthCredentials.signUpWithEmail.mockResolvedValue({
      success: false,
      error: 'Email déjà utilisé',
    });

    await submit(component['signupForm']);

    expect(component['errorMessage']()).toBe('Email déjà utilisé');
    expect(mockPostHogService.enableTracking).not.toHaveBeenCalled();
    expect(mockPostHogService.captureEvent).not.toHaveBeenCalled();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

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
});
