import { LOCALE_ID, provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { submit } from '@angular/forms/signals';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { AuthCredentialsService, AuthOAuthService } from '@core/auth';
import { PostHogService } from '@core/analytics/posthog';
import { Logger } from '@core/logging/logger';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';

import Login from './login';

function createMockActivatedRoute(params: Record<string, string> = {}) {
  return {
    snapshot: {
      queryParamMap: {
        get: (key: string) => params[key] ?? null,
      },
    },
  };
}

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  let mockAuthCredentials: { signInWithEmail: ReturnType<typeof vi.fn> };
  let mockAuthOAuth: { signInWithOAuth: ReturnType<typeof vi.fn> };
  let mockLogger: { error: ReturnType<typeof vi.fn> };
  let mockPostHog: Record<
    'captureEvent' | 'setPendingSignupMethod',
    ReturnType<typeof vi.fn>
  >;
  let navigateSpy: ReturnType<typeof vi.fn>;

  async function setupComponent(
    queryParams: Record<string, string> = {},
  ): Promise<void> {
    mockAuthCredentials = { signInWithEmail: vi.fn() };
    mockAuthOAuth = {
      signInWithOAuth: vi.fn().mockResolvedValue({ success: true }),
    };
    mockLogger = { error: vi.fn() };
    mockPostHog = { captureEvent: vi.fn(), setPendingSignupMethod: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        ...provideTranslocoForTest(),
        { provide: LOCALE_ID, useValue: 'fr-CH' },
        { provide: AuthCredentialsService, useValue: mockAuthCredentials },
        { provide: AuthOAuthService, useValue: mockAuthOAuth },
        { provide: Logger, useValue: mockLogger },
        { provide: PostHogService, useValue: mockPostHog },
        {
          provide: ActivatedRoute,
          useValue: createMockActivatedRoute(queryParams),
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;

    const router = TestBed.inject(Router);
    navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  }

  describe('Component Structure', () => {
    beforeEach(async () => {
      await setupComponent();
    });

    it('should create successfully', () => {
      expect(component).toBeTruthy();
    });

    it('should have errorMessage empty by default with no query params', () => {
      expect(component['errorMessage']()).toBe('');
    });
  });

  it.each([
    ['session_expired', 'Ta session a expiré — reconnecte-toi'],
    ['refresh_failed', 'Reconnexion impossible — réessaie'],
    ['account_blocked', 'Ton compte est en cours de suppression.'],
    ['toString', ''],
  ])('should say why the account was signed out: %s', async (reason, text) => {
    await setupComponent({ reason });

    expect(component['errorMessage']()).toBe(text);
  });

  describe('Scheduled deletion query params', () => {
    it('should set harmonized error message with Swiss date when reason=scheduled-deletion', async () => {
      await setupComponent({
        reason: 'scheduled-deletion',
        date: '2026-02-26T00:00:00Z',
      });

      expect(component['errorMessage']()).toBe(
        "Ton compte est programmé pour suppression le 26.02.2026. Si c'est une erreur, contacte le support.",
      );
    });

    it('should format date in Swiss format (dd.MM.yyyy)', async () => {
      await setupComponent({
        reason: 'scheduled-deletion',
        date: '2026-12-01T00:00:00Z',
      });

      expect(component['errorMessage']()).toContain('01.12.2026');
    });

    it('should not set error message when reason is missing', async () => {
      await setupComponent({ date: '2026-02-26T00:00:00Z' });

      expect(component['errorMessage']()).toBe('');
    });

    it('should not set error message when date is missing', async () => {
      await setupComponent({ reason: 'scheduled-deletion' });

      expect(component['errorMessage']()).toBe('');
    });

    it('should not set error message when reason is a different value', async () => {
      await setupComponent({
        reason: 'other-reason',
        date: '2026-02-26T00:00:00Z',
      });

      expect(component['errorMessage']()).toBe('');
    });
  });

  describe('signIn', () => {
    beforeEach(async () => {
      await setupComponent();
    });

    it('should navigate to dashboard on successful sign in', async () => {
      mockAuthCredentials.signInWithEmail.mockResolvedValue({ success: true });

      component['loginForm']().value.set({
        email: 'test@example.com',
        password: 'password123',
      });

      await submit(component['loginForm']);

      expect(navigateSpy).toHaveBeenCalledWith('/dashboard');
    });

    it('should set error message on failed sign in', async () => {
      mockAuthCredentials.signInWithEmail.mockResolvedValue({
        success: false,
        error: 'Email ou mot de passe incorrect',
      });

      component['loginForm']().value.set({
        email: 'test@example.com',
        password: 'password123',
      });

      await submit(component['loginForm']);

      expect(component['errorMessage']()).toBe(
        'Email ou mot de passe incorrect',
      );
    });

    it('should set error message when form is invalid', async () => {
      await submit(component['loginForm']);

      expect(component['errorMessage']()).toBe(
        'Quelques champs à vérifier avant de continuer',
      );
      expect(mockAuthCredentials.signInWithEmail).not.toHaveBeenCalled();
    });
  });

  describe('returnUrl', () => {
    it('should pass the pending consent URL through both provider buttons', async () => {
      const returnUrl = '/mcp-consent?authorization_id=abc';
      await setupComponent({ returnUrl });
      await fixture.whenStable();

      for (const provider of ['apple', 'google']) {
        fixture.nativeElement
          .querySelector(`[data-testid="${provider}-login-button"]`)
          .click();
        await fixture.whenStable();
      }

      expect(mockAuthOAuth.signInWithOAuth).toHaveBeenCalledWith(
        'apple',
        returnUrl,
      );
      expect(mockAuthOAuth.signInWithOAuth).toHaveBeenCalledWith(
        'google',
        returnUrl,
      );
      // Signing in is not a signup: it must stay out of that funnel.
      expect(mockPostHog.captureEvent).not.toHaveBeenCalled();
      expect(mockPostHog.setPendingSignupMethod).not.toHaveBeenCalled();
    });

    async function signInWith(queryParams: Record<string, string>) {
      await setupComponent(queryParams);
      mockAuthCredentials.signInWithEmail.mockResolvedValue({ success: true });
      component['loginForm']().value.set({
        email: 'test@example.com',
        password: 'password123',
      });
      await submit(component['loginForm']);
    }

    it('should return to the page the guard interrupted', async () => {
      await signInWith({ returnUrl: '/mcp-consent?authorization_id=abc' });

      expect(navigateSpy).toHaveBeenCalledWith(
        '/mcp-consent?authorization_id=abc',
      );
    });

    it('should ignore a protocol-relative returnUrl', async () => {
      await signInWith({ returnUrl: '//evil.example.com' });

      expect(navigateSpy).toHaveBeenCalledWith('/dashboard');
    });

    it('should ignore an absolute returnUrl', async () => {
      await signInWith({ returnUrl: 'https://evil.example.com' });

      expect(navigateSpy).toHaveBeenCalledWith('/dashboard');
    });
  });

  describe('clearMessages', () => {
    beforeEach(async () => {
      await setupComponent();
    });

    it('should reset errorMessage to empty string', () => {
      component['errorMessage'].set('Some error');
      component['clearMessages']();
      expect(component['errorMessage']()).toBe('');
    });
  });

  describe('Date formatting', () => {
    it('new Date toLocaleDateString fr-CH produces dd.MM.yyyy format', () => {
      const formatted = new Date('2026-02-26T00:00:00Z').toLocaleDateString(
        'fr-CH',
      );
      expect(formatted).toBe('26.02.2026');
    });
  });
});
