import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { OAuthProviderButton } from './oauth-provider-button';
import { AuthOAuthService, type OAuthProvider } from '@core/auth';
import { Logger } from '@core/logging/logger';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';

describe('OAuthProviderButton', () => {
  let component: OAuthProviderButton;
  let mockAuthOAuth: { signInWithOAuth: ReturnType<typeof vi.fn> };
  let mockLogger: { error: ReturnType<typeof vi.fn> };

  function createFixture(provider: OAuthProvider = 'google') {
    const fixture = TestBed.createComponent(OAuthProviderButton);
    fixture.componentRef.setInput('provider', provider);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(async () => {
    mockAuthOAuth = {
      signInWithOAuth: vi.fn(),
    };

    mockLogger = {
      error: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [OAuthProviderButton],
      providers: [
        ...provideTranslocoForTest(),
        provideZonelessChangeDetection(),
        provideAnimationsAsync(),
        { provide: AuthOAuthService, useValue: mockAuthOAuth },
        { provide: Logger, useValue: mockLogger },
      ],
    }).compileComponents();

    component = createFixture().componentInstance;
  });

  describe('Component Structure', () => {
    it('should create successfully', () => {
      expect(component).toBeTruthy();
    });

    it('should have output properties defined', () => {
      expect(component.loadingChange).toBeDefined();
      expect(component.authError).toBeDefined();
    });

    it('should have isLoading false by default', () => {
      expect(component['isLoading']()).toBe(false);
    });

    it('should have default buttonType as outlined', () => {
      expect(component.buttonType()).toBe('outlined');
    });
  });

  it.each([
    ['google', 'Continuer avec Google'],
    ['apple', 'Continuer avec Apple'],
  ] as const)('shows the %s button', (provider, label) => {
    const { nativeElement } = createFixture(provider);

    const button = nativeElement.querySelector(
      `[data-testid="${provider}-oauth-button"]`,
    );
    expect(button.textContent).toContain(label);
    expect(
      button.querySelector('mat-icon').getAttribute('data-mat-icon-name'),
    ).toBe(provider);
  });

  it('does not leave for the provider while the parent freezes the button', async () => {
    const fixture = createFixture();
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('button').disabled).toBe(true);
    await fixture.componentInstance['signIn']();

    expect(mockAuthOAuth.signInWithOAuth).not.toHaveBeenCalled();
  });

  describe('signIn - Success Path', () => {
    it('should call the OAuth service with its provider', async () => {
      mockAuthOAuth.signInWithOAuth.mockResolvedValue({ success: true });

      await component['signIn']();

      expect(mockAuthOAuth.signInWithOAuth).toHaveBeenCalledWith(
        'google',
        undefined,
      );
    });

    it('should pass the supplied return URL to OAuth', async () => {
      mockAuthOAuth.signInWithOAuth.mockResolvedValue({ success: true });
      const fixture = createFixture();
      fixture.componentRef.setInput(
        'returnUrl',
        '/mcp-consent?authorization_id=abc',
      );

      await fixture.componentInstance['signIn']();

      expect(mockAuthOAuth.signInWithOAuth).toHaveBeenCalledWith(
        'google',
        '/mcp-consent?authorization_id=abc',
      );
    });

    it('should set isLoading to true when called', async () => {
      mockAuthOAuth.signInWithOAuth.mockResolvedValue({ success: true });

      const promise = component['signIn']();
      expect(component['isLoading']()).toBe(true);

      await promise;
    });

    it('should emit loading true when called', async () => {
      mockAuthOAuth.signInWithOAuth.mockResolvedValue({ success: true });
      const loadingEmitSpy = vi.fn();
      component.loadingChange.subscribe(loadingEmitSpy);

      await component['signIn']();

      expect(loadingEmitSpy).toHaveBeenCalledWith(true);
    });

    it('should not emit error on success', async () => {
      mockAuthOAuth.signInWithOAuth.mockResolvedValue({ success: true });
      const errorEmitSpy = vi.fn();
      component.authError.subscribe(errorEmitSpy);

      await component['signIn']();

      expect(errorEmitSpy).not.toHaveBeenCalled();
    });

    it('should reset isLoading after signIn completes (finally block)', async () => {
      mockAuthOAuth.signInWithOAuth.mockResolvedValue({ success: true });

      await component['signIn']();

      expect(component['isLoading']()).toBe(false);
    });

    it('should ignore a second call while one is already in flight', async () => {
      let resolveAuth!: (value: { success: boolean }) => void;
      mockAuthOAuth.signInWithOAuth.mockReturnValue(
        new Promise((resolve) => {
          resolveAuth = resolve;
        }),
      );

      const firstCall = component['signIn']();
      await component['signIn']();

      expect(mockAuthOAuth.signInWithOAuth).toHaveBeenCalledTimes(1);

      resolveAuth({ success: true });
      await firstCall;
    });
  });

  describe('signIn - Failure Path', () => {
    it('should emit error when API returns failure', async () => {
      mockAuthOAuth.signInWithOAuth.mockResolvedValue({
        success: false,
        error: 'Compte non autorisé',
      });
      const errorEmitSpy = vi.fn();
      component.authError.subscribe(errorEmitSpy);

      await component['signIn']();

      expect(errorEmitSpy).toHaveBeenCalledWith('Compte non autorisé');
    });

    it('should emit default error when no error message provided', async () => {
      mockAuthOAuth.signInWithOAuth.mockResolvedValue({ success: false });
      const errorEmitSpy = vi.fn();
      component.authError.subscribe(errorEmitSpy);

      await component['signIn']();

      expect(errorEmitSpy).toHaveBeenCalledWith(
        'La connexion a échoué — réessaie',
      );
    });

    it('should reset isLoading on failure', async () => {
      mockAuthOAuth.signInWithOAuth.mockResolvedValue({ success: false });

      await component['signIn']();

      expect(component['isLoading']()).toBe(false);
    });

    it('should emit loading false on failure', async () => {
      mockAuthOAuth.signInWithOAuth.mockResolvedValue({ success: false });
      const loadingEmitSpy = vi.fn();
      component.loadingChange.subscribe(loadingEmitSpy);

      await component['signIn']();

      expect(loadingEmitSpy).toHaveBeenCalledWith(false);
    });
  });

  describe('signIn - Exception Path', () => {
    it('should emit error when exception is thrown', async () => {
      mockAuthOAuth.signInWithOAuth.mockRejectedValue(
        new Error('Network error'),
      );
      const errorEmitSpy = vi.fn();
      component.authError.subscribe(errorEmitSpy);

      await component['signIn']();

      expect(errorEmitSpy).toHaveBeenCalledWith(
        'La connexion a échoué — réessaie',
      );
    });

    it('should log error when exception is thrown', async () => {
      const error = new Error('Network error');
      mockAuthOAuth.signInWithOAuth.mockRejectedValue(error);

      await component['signIn']();

      expect(mockLogger.error).toHaveBeenCalledWith(
        'google OAuth error',
        error,
      );
    });

    it('should reset isLoading on exception', async () => {
      mockAuthOAuth.signInWithOAuth.mockRejectedValue(
        new Error('Network error'),
      );

      await component['signIn']();

      expect(component['isLoading']()).toBe(false);
    });

    it('should emit loading false on exception', async () => {
      mockAuthOAuth.signInWithOAuth.mockRejectedValue(
        new Error('Network error'),
      );
      const loadingEmitSpy = vi.fn();
      component.loadingChange.subscribe(loadingEmitSpy);

      await component['signIn']();

      expect(loadingEmitSpy).toHaveBeenCalledWith(false);
    });
  });
});
